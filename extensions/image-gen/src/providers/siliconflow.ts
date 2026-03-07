/**
 * SiliconFlow image generation provider.
 *
 * Uses the OpenAI-compatible /images/generations endpoint.
 */

import type { SiliconFlowConfig } from "../config.js";
import { downloadImage, generateOutputPath, saveBase64Image } from "../utils.js";
import type { GenerateImageInput, GenerateImageResult, ImageGenProvider } from "./base.js";

const DEFAULT_MODEL = "stabilityai/stable-diffusion-3-5-large";
const DEFAULT_BASE_URL = "https://api.siliconflow.cn/v1";

export class SiliconFlowProvider implements ImageGenProvider {
  readonly name = "siliconflow";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(config: SiliconFlowConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model ?? DEFAULT_MODEL;
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  }

  async generate(input: GenerateImageInput): Promise<GenerateImageResult> {
    const url = `${this.baseUrl}/images/generations`;

    const body: Record<string, unknown> = {
      model: this.model,
      prompt: input.prompt,
      response_format: "b64_json",
    };

    // Map input.count to batch_size or n depending on the model (SiliconFlow handles this, but Qwen prefers batch_size)
    const isQwen = this.model.toLowerCase().includes("qwen");
    if (isQwen) {
      body.batch_size = input.count ?? 1;
    } else {
      body.n = input.count ?? 1;
    }

    if (input.negativePrompt) {
      body.negative_prompt = input.negativePrompt;
    }

    // Qwen models use image_size string instead of width/height
    if (isQwen) {
      if (input.width && input.height) {
        body.image_size = `${input.width}x${input.height}`;
      } else {
        body.image_size = "1024x1024"; // Qwen default
      }
    } else {
      if (input.width) body.width = input.width;
      if (input.height) body.height = input.height;
    }

    if (input.numInferenceSteps) {
      body.num_inference_steps = input.numInferenceSteps;
    }

    if (input.guidanceScale) {
      body.guidance_scale = input.guidanceScale;
    }

    const res = await fetch(url, {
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
      throw new Error(`SiliconFlow API error ${res.status}: ${text}`);
    }

    const json = (await res.json()) as SiliconFlowResponse;
    const images: GenerateImageResult["images"] = [];

    const items = json.data ?? [];
    const useIndex = items.length > 1 || (input.count && input.count > 1);
    let counter = 0;

    for (const item of items) {
      const filePath = generateOutputPath(
        input.outputDir,
        input.filename,
        ".png",
        useIndex ? ++counter : undefined,
      );

      if (item.b64_json) {
        await saveBase64Image(item.b64_json, filePath);
      } else if (item.url) {
        await downloadImage(item.url, filePath, { signal: input.signal });
      } else {
        continue;
      }

      images.push({ filePath, mimeType: "image/png" });
    }

    if (images.length === 0) {
      throw new Error("SiliconFlow returned no image data.");
    }

    return { images, model: this.model };
  }
}

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

interface SiliconFlowResponse {
  data?: Array<{
    b64_json?: string;
    url?: string;
  }>;
}
