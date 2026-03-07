/**
 * Provider factory — creates the appropriate ImageGenProvider by name.
 * API keys are passed via config at construction time, never exposed to callers.
 */

import type {
  GeminiConfig,
  LovartConfig,
  ModelScopeConfig,
  ProviderName,
  SiliconFlowConfig,
} from "../config.js";
import type { ImageGenProvider } from "./base.js";
import { GeminiProvider } from "./gemini.js";
import { LovartProvider } from "./lovart.js";
import { ModelScopeProvider } from "./modelscope.js";
import { SiliconFlowProvider } from "./siliconflow.js";

export { type ImageGenProvider } from "./base.js";

export function createProvider(
  name: ProviderName,
  config: GeminiConfig | SiliconFlowConfig | ModelScopeConfig | LovartConfig,
): ImageGenProvider {
  switch (name) {
    case "gemini":
      return new GeminiProvider(config as GeminiConfig);
    case "siliconflow":
      return new SiliconFlowProvider(config as SiliconFlowConfig);
    case "modelscope":
      return new ModelScopeProvider(config as ModelScopeConfig);
    case "lovart":
      return new LovartProvider(config as LovartConfig);
    default:
      throw new Error(`Unknown image-gen provider: ${name}`);
  }
}
