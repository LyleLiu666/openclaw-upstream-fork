/**
 * Lovart image generation provider.
 *
 * Uses the Lovart async task API:
 *   1. Submit a task via POST /api/v1/task
 *   2. Poll GET /api/v1/task/{id} until completed
 *   3. Download result images
 */

import type { LovartConfig } from "../config.js";
import { downloadImage, generateOutputPath } from "../utils.js";
import type { GenerateImageInput, GenerateImageResult, ImageGenProvider } from "./base.js";

const API_BASE = "https://api.lovart.ai/api/v1";
const POLL_INTERVAL_MS = 3_000;
const MAX_POLL_ATTEMPTS = 60; // 3 minutes max

export class LovartProvider implements ImageGenProvider {
  readonly name = "lovart";
  private readonly apiKey: string;

  constructor(config: LovartConfig) {
    this.apiKey = config.apiKey;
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
      throw new Error("Lovart task completed but returned no images.");
    }

    return { images };
  }

  private async submitTask(input: GenerateImageInput): Promise<string> {
    const body: Record<string, unknown> = {
      prompt: input.prompt,
    };

    if (input.negativePrompt) body.negative_prompt = input.negativePrompt;
    if (input.width) body.width = input.width;
    if (input.height) body.height = input.height;
    if (input.count && input.count > 1) body.num_images = input.count;

    const res = await fetch(`${API_BASE}/task`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: input.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Lovart submit error ${res.status}: ${text}`);
    }

    const json = (await res.json()) as { data?: { task_id?: string } };
    const taskId = json.data?.task_id;

    if (!taskId) {
      throw new Error("Lovart did not return a task_id.");
    }

    return taskId;
  }

  private async pollTask(taskId: string, signal?: AbortSignal): Promise<string[]> {
    const url = `${API_BASE}/task/${taskId}`;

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
        throw new Error(`Lovart poll error ${res.status}: ${text}`);
      }

      const json = (await res.json()) as TaskResponse;
      const status = json.data?.status;

      if (status === "completed" || status === "success") {
        return (json.data?.images ?? [])
          .map((img) => img.url)
          .filter((u): u is string => typeof u === "string");
      }

      if (status === "failed" || status === "error") {
        const msg = json.data?.error ?? "unknown error";
        throw new Error(`Lovart task failed: ${msg}`);
      }

      // pending / processing — continue polling
    }

    throw new Error(`Lovart task ${taskId} timed out after ${MAX_POLL_ATTEMPTS} poll attempts.`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

interface TaskResponse {
  data?: {
    status?: string;
    error?: string;
    images?: Array<{ url?: string }>;
  };
}
