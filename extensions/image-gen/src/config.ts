/**
 * Configuration validation and defaults for the image-gen plugin.
 *
 * API keys are resolved from pluginConfig first, then environment variables.
 * This resolution happens inside the Node.js process — agents never see keys.
 */

const PROVIDER_NAMES = ["gemini", "siliconflow", "modelscope", "lovart"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export interface GeminiConfig {
  apiKeys: string[];
  model?: string;
}

export interface SiliconFlowConfig {
  apiKeys: string[];
  model?: string;
  baseUrl?: string;
}

export interface ModelScopeConfig {
  apiKeys: string[];
  model?: string;
}

export interface LovartConfig {
  apiKeys: string[];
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
): string[] {
  const fromConfig = collectKeysFromProviderSection(providerSection);
  if (fromConfig.length > 0) return fromConfig;

  const envVar = ENV_KEY_MAP[providerName];
  const fromEnv = parseKeyList(process.env[envVar]);
  if (fromEnv.length > 0) return fromEnv;

  throw new Error(
    `Missing API key for provider "${providerName}". ` +
      `Set it in plugin config (${providerName}.apiKey (comma/newline-separated) or ${providerName}.apiKeys[]) ` +
      `or via env var ${envVar} (comma/newline-separated).`,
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
      apiKeys: providerName === "gemini" ? activeKey : collectKeysFromProviderSection(geminiRaw),
      model: (geminiRaw?.model as string) ?? DEFAULT_GEMINI_MODEL,
    },
    siliconflow: {
      apiKeys:
        providerName === "siliconflow" ? activeKey : collectKeysFromProviderSection(siliconflowRaw),
      model: (siliconflowRaw?.model as string) ?? DEFAULT_SILICONFLOW_MODEL,
      baseUrl: (siliconflowRaw?.baseUrl as string) ?? DEFAULT_SILICONFLOW_BASE_URL,
    },
    modelscope: {
      apiKeys:
        providerName === "modelscope" ? activeKey : collectKeysFromProviderSection(modelscopeRaw),
      model: (modelscopeRaw?.model as string) ?? DEFAULT_MODELSCOPE_MODEL,
    },
    lovart: {
      apiKeys: providerName === "lovart" ? activeKey : collectKeysFromProviderSection(lovartRaw),
    },
  };
}

function parseKeyList(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(/[,\n\r;]+/g)
      .map((k) => k.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value
      .flatMap((v) => parseKeyList(v))
      .map((k) => k.trim())
      .filter(Boolean);
  }
  return [];
}

function collectKeysFromProviderSection(section: Record<string, unknown> | undefined): string[] {
  if (!section) return [];
  const keys = [...parseKeyList(section.apiKey), ...parseKeyList(section.apiKeys)];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}
