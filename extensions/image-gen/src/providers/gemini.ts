/**
 * Gemini image generation provider.
 *
 * Uses the Gemini generateContent API with response_modalities=["IMAGE"].
 * Ported from skills/nano-banana-pro/scripts/generate_image.py.
 */

import { getSharedApiKeyPool, type ApiKeyPool } from "../api-keys.js";
import type { GeminiConfig } from "../config.js";
import { ImageGenHttpError } from "../errors.js";
import { parseRetryAfterMs, readResponseText } from "../http.js";
import { generateOutputPath, saveBase64Image } from "../utils.js";
import type { GenerateImageInput, GenerateImageResult, ImageGenProvider } from "./base.js";

const DEFAULT_MODEL = "gemini-2.0-flash-preview-image-generation";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiProvider implements ImageGenProvider {
  readonly name = "gemini";
  private readonly apiKeys: ApiKeyPool;
  private readonly model: string;

  constructor(config: GeminiConfig) {
    this.apiKeys = getSharedApiKeyPool(this.name, config.apiKeys);
    this.model = config.model ?? DEFAULT_MODEL;
  }

  async generate(input: GenerateImageInput): Promise<GenerateImageResult> {
    return this.apiKeys.run(async (apiKey) => {
      const url = `${API_BASE}/${this.model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const body = {
        contents: [{ parts: [{ text: input.prompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          ...(input.width && input.height
            ? { imageConfig: { imageSize: this.resolveResolution(input.width, input.height) } }
            : {}),
        },
      };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: input.signal,
      });

      if (!res.ok) {
        const text = await readResponseText(res);
        throw new ImageGenHttpError(this.name, res.status, text, {
          retryAfterMs: parseRetryAfterMs(res),
        });
      }

      const json = (await res.json()) as GeminiResponse;

      const images: GenerateImageResult["images"] = [];

      const parts = json.candidates?.[0]?.content?.parts ?? [];
      const useIndex = parts.length > 1 || (input.count && input.count > 1);
      let counter = 0;

      for (const part of parts) {
        if (part.inlineData?.data) {
          const mimeType = part.inlineData.mimeType ?? "image/png";
          const ext = mimeType.includes("jpeg") ? ".jpg" : ".png";
          const filePath = generateOutputPath(
            input.outputDir,
            input.filename,
            ext,
            useIndex ? ++counter : undefined,
          );
          await saveBase64Image(part.inlineData.data, filePath);
          images.push({ filePath, mimeType });
        }
      }

      if (images.length === 0) {
        throw new Error("Gemini returned no image data in response.");
      }

      return { images, model: this.model };
    });
  }

  /**
   * Map pixel dimensions to Gemini's resolution labels.
   */
  private resolveResolution(width: number, height: number): string {
    const maxDim = Math.max(width, height);
    if (maxDim >= 3000) return "4K";
    if (maxDim >= 1500) return "2K";
    return "1K";
  }
}

// ---------------------------------------------------------------------------
// Response types (only what we need)
// ---------------------------------------------------------------------------

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType?: string;
          data?: string; // base64
        };
      }>;
    };
  }>;
}
