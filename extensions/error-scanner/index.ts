/**
 * error-scanner – LLM Error Scanner Extension Plugin
 *
 * Listens for LLM provider errors via the AgentEvent bus and notifies
 * a configurable agent session when errors accumulate past a threshold.
 *
 * Uses a sliding-window + cooldown strategy to aggregate errors and
 * avoid spamming the user with repeated notifications on transient
 * provider failures (e.g. API key expiry, rate limits).
 *
 * --- Filtering strategy ---
 *
 * The lifecycle:error event is emitted for ALL agent failures, including
 * context overflow, session corruption, ACP runtime errors, etc.
 * We only care about LLM **provider** errors — the kind that indicate
 * a broken API key, rate limit, network issue, or billing problem.
 * We use keyword matching against the error message to distinguish these
 * from non-provider failures that the user can't fix from the provider side.
 */

// ── Types ───────────────────────────────────────────────────────────

type ErrorEntry = {
  ts: number;
  provider: string;
  error: string;
};

type PluginConfig = {
  targetSessionKey?: string;
  cooldownMs?: number;
  maxErrorsPerWindow?: number;
  windowMs?: number;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PluginAPI = any;

// ── Defaults ────────────────────────────────────────────────────────

const DEFAULT_SESSION_KEY = "agent:main:main";
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_MAX_ERRORS = 3;
const DEFAULT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

// ── Provider error detection ────────────────────────────────────────

/**
 * Keywords that strongly indicate a provider-level error (as opposed to
 * a user-level error like context overflow or session corruption).
 *
 * Each pattern is tested case-insensitively against the error string.
 */
const PROVIDER_ERROR_PATTERNS: RegExp[] = [
  /\b(401|403|429)\b/, // HTTP status codes: auth / rate limit
  /\bunauthorized\b/i,
  /\bforbidden\b/i,
  /\brate.?limit/i,
  /\bquota\b/i,
  /\binsufficient.?funds/i,
  /\bbilling\b/i,
  /\bcredit/i,
  /\bapi.?key/i,
  /\binvalid.?key/i,
  /\bexpired\b/i,
  /\bauth(entication)?\s*(failed|error|invalid)/i,
  /\btimeout\b/i,
  /\bconnection\s*(refused|reset|closed)/i,
  /\bECONNREFUSED\b/,
  /\bETIMEDOUT\b/,
  /\bECONNRESET\b/,
  /\bnetwork\s*error/i,
  /\bfetch\s*failed/i,
  /\b50[0-4]\b/, // Server errors: 500-504
  /\bservice\s*unavailable/i,
  /\bbad\s*gateway/i,
  /\bgateway\s*timeout/i,
  /\boverloaded/i,
  /\bcapacity/i,
  /\bmodel\s*not\s*found/i,
  /\bmodel.*does\s*not\s*exist/i,
  /\binvalid\s*model/i,
];

/**
 * Keywords that indicate a non-provider error. These should NOT trigger
 * notifications because they are user/session-level issues.
 */
const IGNORE_ERROR_PATTERNS: RegExp[] = [
  /context.?(overflow|limit|exceeded)/i, // User's conversation too long
  /compaction/i, // Internal compaction failure
  /role.?ordering/i, // Session corruption
  /function\s*call\s*turn/i, // Gemini ordering bug
  /session.*corrupted/i,
  /ACP.*failed/i, // ACP runtime, not LLM provider
  /send\s*blocked/i,
];

function isLikelyProviderError(errorText: string): boolean {
  // First check if it's a known non-provider error
  for (const pattern of IGNORE_ERROR_PATTERNS) {
    if (pattern.test(errorText)) return false;
  }
  // Then check if it matches a provider error pattern
  for (const pattern of PROVIDER_ERROR_PATTERNS) {
    if (pattern.test(errorText)) return true;
  }
  return false;
}

/**
 * Attempt to extract a provider hint from the error text.
 * Many error messages mention the provider name or URL.
 */
function extractProviderHint(errorText: string): string {
  // Common provider names that may appear in error messages
  const providers = [
    "openai",
    "anthropic",
    "claude",
    "gemini",
    "google",
    "openrouter",
    "deepseek",
    "qwen",
    "minimax",
    "groq",
    "together",
    "fireworks",
    "mistral",
    "cohere",
    "codex",
  ];
  const lower = errorText.toLowerCase();
  for (const p of providers) {
    if (lower.includes(p)) return p;
  }
  return "unknown";
}

// ── Core logic (pure, testable) ─────────────────────────────────────

function pruneOldErrors(buffer: ErrorEntry[], windowMs: number): void {
  const cutoff = Date.now() - windowMs;
  while (buffer.length > 0 && buffer[0].ts < cutoff) {
    buffer.shift();
  }
}

/**
 * Count distinct providers in the buffer.
 * If the same provider keeps erroring, we count it as 1 unique provider
 * to avoid over-counting a single broken key.
 */
function countDistinctProviders(buffer: ErrorEntry[]): number {
  const seen = new Set<string>();
  for (const e of buffer) {
    seen.add(e.provider);
  }
  return seen.size;
}

function shouldNotify(
  buffer: ErrorEntry[],
  maxErrors: number,
  lastNotifyTs: number,
  cooldownMs: number,
): boolean {
  if (Date.now() - lastNotifyTs < cooldownMs) return false;
  return buffer.length >= maxErrors;
}

function formatErrorSummary(buffer: ErrorEntry[]): string {
  // Deduplicate: show each unique provider + error combo once,
  // with a count if it occurred multiple times.
  const counts = new Map<string, { entry: ErrorEntry; count: number }>();
  for (const e of buffer) {
    // Truncate long errors to keep the summary readable
    const shortError = e.error.length > 200 ? e.error.slice(0, 200) + "…" : e.error;
    const key = `${e.provider}::${shortError}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count++;
    } else {
      counts.set(key, { entry: { ...e, error: shortError }, count: 1 });
    }
  }

  const lines = Array.from(counts.values()).map(({ entry, count }) => {
    const suffix = count > 1 ? ` (×${count})` : "";
    return `- [${entry.provider}] ${entry.error}${suffix}`;
  });

  const distinctProviders = countDistinctProviders(buffer);
  const providerNote =
    distinctProviders === 1
      ? `（均来自 ${buffer[0].provider}）`
      : `（涉及 ${distinctProviders} 个 provider）`;

  return [
    `⚠️ [error-scanner] 检测到 ${buffer.length} 个 LLM Provider 错误${providerNote}：`,
    ...lines,
    "",
    "请检查 provider 配置、API Key 余额或网络状态。",
  ].join("\n");
}

// ── Plugin entry ────────────────────────────────────────────────────

export default function register(api: PluginAPI) {
  const pluginCfg: PluginConfig = api.config?.plugins?.entries?.["error-scanner"]?.config ?? {};

  const targetSessionKey = pluginCfg.targetSessionKey ?? DEFAULT_SESSION_KEY;
  const cooldownMs = pluginCfg.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const maxErrors = pluginCfg.maxErrorsPerWindow ?? 5;
  const windowMs = pluginCfg.windowMs ?? 60000;

  const errorBuffer: ErrorEntry[] = [];
  let lastNotifyTs = 0;
  let unsubscribe: (() => void) | undefined;
  let timer: NodeJS.Timeout | undefined;

  // ── Flush & notify ──

  function flushAndNotify(): void {
    if (errorBuffer.length === 0) return;

    lastNotifyTs = Date.now();

    const text = formatErrorSummary(errorBuffer);
    errorBuffer.length = 0;

    api.runtime.system.enqueueSystemEvent(text, {
      sessionKey: targetSessionKey,
    });
    api.runtime.system.requestHeartbeatNow({
      reason: "error-scanner-alert",
      sessionKey: targetSessionKey,
    });

    api.logger.info(`[error-scanner] Notified session ${targetSessionKey}`);
  }

  // ── Service lifecycle ──

  api.registerService({
    id: "error-scanner",
    start: () => {
      api.logger.info(
        `[error-scanner] Started – target=${targetSessionKey} cooldown=${cooldownMs}ms threshold=${maxErrors} window=${windowMs}ms`,
      );

      unsubscribe = api.runtime.events.onAgentEvent(
        (evt: { stream: string; ts: number; data: Record<string, unknown> }) => {
          // Only care about lifecycle error phase
          if (evt.stream !== "lifecycle") return;
          if (evt.data.phase !== "error") return;

          const errorText = String(evt.data.error ?? "");
          if (!errorText) return;

          // Filter: only capture LLM provider errors
          if (!isLikelyProviderError(errorText)) return;

          errorBuffer.push({
            ts: evt.ts,
            provider: extractProviderHint(errorText),
            error: errorText,
          });

          pruneOldErrors(errorBuffer, windowMs);

          if (shouldNotify(errorBuffer, maxErrors, lastNotifyTs, cooldownMs)) {
            flushAndNotify();
          }
        },
      );

      // Fallback timer: flush errors if they reach threshold while idle
      timer = setInterval(() => {
        pruneOldErrors(errorBuffer, windowMs);
        if (shouldNotify(errorBuffer, maxErrors, lastNotifyTs, cooldownMs)) {
          flushAndNotify();
        }
      }, cooldownMs).unref?.();
    },
    stop: () => {
      if (unsubscribe) unsubscribe();
      if (timer) clearInterval(timer);
      api.logger.info("[error-scanner] Stopped");
    },
  });
}
