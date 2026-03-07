/**
 * Configuration validation and defaults for the image-gen plugin.
 *
 * API keys are resolved from pluginConfig first, then environment variables.
 * This resolution happens inside the Node.js process — agents never see keys.
 */

const PROVIDER_NAMES = ["gemini", "siliconflow", "modelscope", "lovart"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export interface GeminiConfig {
  apiKey: string;
  model?: string;
}

export interface SiliconFlowConfig {
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

export interface ModelScopeConfig {
  apiKey: string;
  model?: string;
}

export interface LovartConfig {
  apiKey: string;
}

export interface ResolvedImageGenConfig {
  provider: ProviderName;
  gemini: GeminiConfig;
  siliconflow: SiliconFlowConfig;
  modelscope: ModelScopeConfig;
  lovart: LovartConfig;
}

// ---------------------------------------------------------------------------
// Environment variable fallback map
// ---------------------------------------------------------------------------

const ENV_KEY_MAP: Record<ProviderName, string> = {
  gemini: "GEMINI_API_KEY",
  siliconflow: "SILICONFLOW_API_KEY",
  modelscope: "DASHSCOPE_API_KEY",
  lovart: "LOVART_API_KEY",
};

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash-preview-image-generation";
const DEFAULT_SILICONFLOW_MODEL = "stabilityai/stable-diffusion-3-5-large";
const DEFAULT_SILICONFLOW_BASE_URL = "https://api.siliconflow.cn/v1";
const DEFAULT_MODELSCOPE_MODEL = "wanx-v1";

// ---------------------------------------------------------------------------
// Resolve
// ---------------------------------------------------------------------------

function resolveApiKey(
  providerName: ProviderName,
  providerSection: Record<string, unknown> | undefined,
): string {
  const fromConfig =
    providerSection && typeof providerSection.apiKey === "string"
      ? providerSection.apiKey.trim()
      : "";

  if (fromConfig) return fromConfig;

  const envVar = ENV_KEY_MAP[providerName];
  const fromEnv = process.env[envVar]?.trim() ?? "";

  if (fromEnv) return fromEnv;

  throw new Error(
    `Missing API key for provider "${providerName}". ` +
      `Set it in plugin config (${providerName}.apiKey) or via env var ${envVar}.`,
  );
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v != null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
}

/**
 * Parse and validate raw plugin config, resolving API keys and defaults.
 * Throws with a readable message on missing / invalid values.
 */
export function resolveImageGenConfig(
  raw: Record<string, unknown> | undefined,
): ResolvedImageGenConfig {
  if (!raw) {
    throw new Error("image-gen plugin config is required.");
  }

  const provider = typeof raw.provider === "string" ? raw.provider.trim() : "";

  if (!provider || !PROVIDER_NAMES.includes(provider as ProviderName)) {
    throw new Error(
      `Invalid or missing provider "${provider}". Choose one of: ${PROVIDER_NAMES.join(", ")}`,
    );
  }

  const providerName = provider as ProviderName;

  const geminiRaw = asRecord(raw.gemini);
  const siliconflowRaw = asRecord(raw.siliconflow);
  const modelscopeRaw = asRecord(raw.modelscope);
  const lovartRaw = asRecord(raw.lovart);

  // We only require the API key for the *active* provider.
  // Other providers may or may not have keys configured.
  const activeSection = asRecord(raw[providerName]);
  const activeKey = resolveApiKey(providerName, activeSection);

  return {
    provider: providerName,
    gemini: {
      apiKey: providerName === "gemini" ? activeKey : ((geminiRaw?.apiKey as string) ?? ""),
      model: (geminiRaw?.model as string) ?? DEFAULT_GEMINI_MODEL,
    },
    siliconflow: {
      apiKey:
        providerName === "siliconflow" ? activeKey : ((siliconflowRaw?.apiKey as string) ?? ""),
      model: (siliconflowRaw?.model as string) ?? DEFAULT_SILICONFLOW_MODEL,
      baseUrl: (siliconflowRaw?.baseUrl as string) ?? DEFAULT_SILICONFLOW_BASE_URL,
    },
    modelscope: {
      apiKey: providerName === "modelscope" ? activeKey : ((modelscopeRaw?.apiKey as string) ?? ""),
      model: (modelscopeRaw?.model as string) ?? DEFAULT_MODELSCOPE_MODEL,
    },
    lovart: {
      apiKey: providerName === "lovart" ? activeKey : ((lovartRaw?.apiKey as string) ?? ""),
    },
  };
}
