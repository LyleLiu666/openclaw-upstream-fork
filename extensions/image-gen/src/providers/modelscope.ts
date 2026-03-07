/**
 * ModelScope (DashScope) image generation provider.
 *
 * Uses the DashScope async task API:
 *   1. Submit a task
 *   2. Poll for completion
 *   3. Download result images
 */

import type { ModelScopeConfig } from "../config.js";
import { downloadImage, generateOutputPath } from "../utils.js";
import type { GenerateImageInput, GenerateImageResult, ImageGenProvider } from "./base.js";

const DEFAULT_MODEL = "wanx-v1";
const API_URL = "https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis";
const TASK_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";
const POLL_INTERVAL_MS = 3_000;
const MAX_POLL_ATTEMPTS = 60; // 3 minutes max

export class ModelScopeProvider implements ImageGenProvider {
  readonly name = "modelscope";
  private readonly apiKey: string;
  private readonly model: string;

  constructor(config: ModelScopeConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model ?? DEFAULT_MODEL;
  }

  async generate(input: GenerateImageInput): Promise<GenerateImageResult> {
    // Step 1: Submit task
    const taskId = await this.submitTask(input);

    // Step 2: Poll until done
    const imageUrls = await this.pollTask(taskId, input.signal);

    // Step 3: Download images
    const images: GenerateImageResult["images"] = [];
    const useIndex = imageUrls.length > 1 || (input.count && input.count > 1);
    let counter = 0;

    for (const url of imageUrls) {
      const filePath = generateOutputPath(
        input.outputDir,
        input.filename,
        ".png",
        useIndex ? ++counter : undefined,
      );
      await downloadImage(url, filePath, { signal: input.signal });
      images.push({ filePath, mimeType: "image/png" });
    }

    if (images.length === 0) {
      throw new Error("ModelScope task completed but returned no images.");
    }

    return { images, model: this.model };
  }

  private async submitTask(input: GenerateImageInput): Promise<string> {
    const body = {
      model: this.model,
      input: {
        prompt: input.prompt,
        ...(input.negativePrompt ? { negative_prompt: input.negativePrompt } : {}),
      },
      parameters: {
        n: input.count ?? 1,
        ...(input.width ? { width: input.width } : {}),
        ...(input.height ? { height: input.height } : {}),
      },
    };

    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        "X-DashScope-Async": "enable",
      },
      body: JSON.stringify(body),
      signal: input.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`ModelScope submit error ${res.status}: ${text}`);
    }

    const json = (await res.json()) as { output?: { task_id?: string } };
    const taskId = json.output?.task_id;

    if (!taskId) {
      throw new Error("ModelScope did not return a task_id.");
    }

    return taskId;
  }

  private async pollTask(taskId: string, signal?: AbortSignal): Promise<string[]> {
    const url = `${TASK_URL}/${taskId}`;

    for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
      if (signal?.aborted) throw signal.reason ?? new Error("AbortError");
      await sleep(POLL_INTERVAL_MS);
      if (signal?.aborted) throw signal.reason ?? new Error("AbortError");

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`ModelScope poll error ${res.status}: ${text}`);
      }

      const json = (await res.json()) as TaskStatusResponse;
      const status = json.output?.task_status;

      if (status === "SUCCEEDED") {
        return (json.output?.results ?? [])
          .map((r) => r.url)
          .filter((u): u is string => typeof u === "string");
      }

      if (status === "FAILED") {
        const msg = json.output?.message ?? "unknown error";
        throw new Error(`ModelScope task failed: ${msg}`);
      }

      // PENDING or RUNNING — continue polling
    }

    throw new Error(
      `ModelScope task ${taskId} timed out after ${MAX_POLL_ATTEMPTS} poll attempts.`,
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

interface TaskStatusResponse {
  output?: {
    task_status?: string;
    message?: string;
    results?: Array<{ url?: string }>;
  };
}
