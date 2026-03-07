/**
 * Abstract provider interface for image generation.
 *
 * Each concrete provider (Gemini, SiliconFlow, etc.) implements this interface.
 * API keys are injected at construction time — callers only pass business params.
 */

export interface ImageGenProvider {
  /** Provider identifier (e.g. "gemini", "siliconflow") */
  readonly name: string;

  /** Generate images from a text prompt. */
  generate(input: GenerateImageInput): Promise<GenerateImageResult>;
}

export interface GenerateImageInput {
  /** Image description / prompt */
  prompt: string;
  /** What to avoid in the image */
  negativePrompt?: string;
  /** Target width in pixels */
  width?: number;
  /** Target height in pixels */
  height?: number;
  /** Number of images to generate (default: 1) */
  count?: number;
  /** Number of denoising steps (e.g. for diffusion models) */
  numInferenceSteps?: number;
  /** Guidance scale / CFG scale (e.g. for diffusion models) */
  guidanceScale?: number;
  /** Directory to save output images */
  outputDir: string;
  /** Output filename hint (e.g. space-cat.png) */
  filename?: string;
  /** Optional cancellation signal */
  signal?: AbortSignal;
}

export interface GenerateImageResult {
  images: Array<{
    /** Absolute path to the saved image file */
    filePath: string;
    /** MIME type (e.g. "image/png") */
    mimeType: string;
  }>;
  /** The model actually used for this generation */
  model?: string;
}
