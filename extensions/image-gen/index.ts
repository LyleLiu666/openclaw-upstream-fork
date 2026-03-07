/**
 * image-gen plugin entry point.
 *
 * Registers a single `image_gen` tool that delegates to the configured provider.
 * API keys are resolved internally — the tool schema exposes NO key parameters.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { AgentToolResult } from "@mariozechner/pi-agent-core";
import { Type } from "@sinclair/typebox";
import { resolvePreferredOpenClawTmpDir } from "openclaw/plugin-sdk";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { resolveImageGenConfig } from "./src/config.js";
import { createProvider } from "./src/providers/index.js";

function resolveOutputDir(api: OpenClawPluginApi): string {
  // Respect the user's configured outputDir if set, otherwise fallback to OpenClaw temp
  const base = api.pluginConfig?.outputDir;
  if (typeof base === "string" && base.trim()) return base;

  return path.join(resolvePreferredOpenClawTmpDir(), "image-gen");
}

const imageGenPlugin = {
  id: "image-gen",
  name: "Image Generation",
  description: "Multi-provider AI image generation tool.",

  register(api: OpenClawPluginApi) {
    api.registerTool({
      name: "image_gen",
      label: "Image Generator",
      description:
        "Generate images from text prompts using AI. " +
        "Returns the file path(s) of the saved images. " +
        "The provider is auto-configured — just supply a prompt.",

      parameters: Type.Object({
        prompt: Type.String({ description: "Detailed image description" }),
        negative_prompt: Type.Optional(Type.String({ description: "What to avoid in the image" })),
        width: Type.Optional(
          Type.Integer({ minimum: 256, maximum: 4096, description: "Image width in pixels" }),
        ),
        height: Type.Optional(
          Type.Integer({ minimum: 256, maximum: 4096, description: "Image height in pixels" }),
        ),
        count: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 10,
            description: "Number of images to generate (default: 1)",
          }),
        ),
        num_inference_steps: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 150,
            description: "Number of denoising steps (e.g. 20-50 for diffusion models)",
          }),
        ),
        guidance_scale: Type.Optional(
          Type.Number({
            minimum: 0,
            maximum: 20,
            description: "Guidance scale / CFG scale (e.g. 7.5)",
          }),
        ),
        filename: Type.Optional(
          Type.String({ description: "Output filename hint (e.g. space-cat.png)" }),
        ),
      }),

      async execute(
        _id: string,
        params: Record<string, unknown>,
        signal?: AbortSignal,
      ): Promise<AgentToolResult<unknown>> {
        const prompt = typeof params.prompt === "string" ? params.prompt.trim() : "";
        if (!prompt) {
          throw new Error("prompt is required");
        }

        const config = resolveImageGenConfig((api.pluginConfig ?? {}) as Record<string, unknown>);

        const providerConfig = config[config.provider];
        const provider = createProvider(config.provider, providerConfig);
        const outputDir = resolveOutputDir(api);

        const result = await provider.generate({
          prompt,
          negativePrompt:
            typeof params.negative_prompt === "string" ? params.negative_prompt : undefined,
          width: typeof params.width === "number" ? params.width : undefined,
          height: typeof params.height === "number" ? params.height : undefined,
          count: typeof params.count === "number" ? params.count : 1,
          numInferenceSteps:
            typeof params.num_inference_steps === "number" ? params.num_inference_steps : undefined,
          guidanceScale:
            typeof params.guidance_scale === "number" ? params.guidance_scale : undefined,
          filename: typeof params.filename === "string" ? params.filename : undefined,
          signal,
          outputDir,
        });

        // Semantics: when `filename` is provided and `count=1`, we intentionally allow overwriting the
        // target file (OS-like behavior). For IM attachments, we copy into OpenClaw tmp with a unique name.

        // Format response with MEDIA: tokens for auto-attachment on IM channels
        const lines: string[] = [];

        // Always place an isolated copy into OpenClaw tmp for the MEDIA plugin reader
        // Because user outputDir might be outside localRoots whitelist
        const mediaTmpDir = path.join(resolvePreferredOpenClawTmpDir(), "image-gen-media");
        await fs.mkdir(mediaTmpDir, { recursive: true });

        for (const img of result.images) {
          lines.push(`Image saved: ${img.filePath}`);

          try {
            // Uniquify the temporary sandbox filename so it doesn't collide with parallel generations
            const ts = Date.now().toString(36);
            const rand = Math.random().toString(36).slice(2, 6);
            const ext = path.extname(img.filePath);
            const safeName = path.basename(img.filePath, ext) + `-${ts}-${rand}` + ext;

            const tmpPath = path.join(mediaTmpDir, safeName);
            await fs.copyFile(img.filePath, tmpPath);
            lines.push(`MEDIA: ${tmpPath}`);
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            lines.push(`(Could not attach media to chat: ${message})`);
          }
        }
        if (result.model) {
          lines.push(`Model: ${result.model}`);
        }

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          details: {},
        };
      },
    });
  },
};

export default imageGenPlugin;
