import crypto from "node:crypto";
import { ImageGenHttpError } from "./errors.js";

export type ApiKeyPoolOptions = {
  label?: string;
  rateLimitCooldownMs?: number;
  quotaCooldownMs?: number;
};

type ApiKeyState = {
  key: string;
  disabledUntil: number;
};

const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60_000;
const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60_000;

function dedupeKeys(keys: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of keys) {
    const key = raw.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function classifyRotationFromHttpError(
  err: ImageGenHttpError,
  options: Required<Pick<ApiKeyPoolOptions, "rateLimitCooldownMs" | "quotaCooldownMs">>,
): { disableUntil: number | "permanent" } | null {
  if (err.status === 401 || err.status === 403) {
    return { disableUntil: "permanent" };
  }
  if (err.status === 429) {
    const cooldown = err.retryAfterMs ?? options.rateLimitCooldownMs;
    return { disableUntil: Date.now() + cooldown };
  }
  if (err.status === 402) {
    return { disableUntil: Date.now() + options.quotaCooldownMs };
  }
  if (err.status === 400) {
    // Best-effort: only rotate on clearly key-related 400s (quota, invalid key/token).
    const body = err.bodyText.toLowerCase();
    const keyRelated =
      body.includes("quota") ||
      body.includes("rate limit") ||
      body.includes("api key") ||
      body.includes("apikey") ||
      body.includes("insufficient") ||
      body.includes("payment");
    if (keyRelated) {
      return { disableUntil: Date.now() + options.quotaCooldownMs };
    }
  }
  return null;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export class ApiKeyPool {
  private readonly label: string;
  private readonly options: Required<
    Pick<ApiKeyPoolOptions, "rateLimitCooldownMs" | "quotaCooldownMs">
  >;
  private readonly keys: ApiKeyState[];
  private cursor = 0;

  constructor(keys: string[], options?: ApiKeyPoolOptions) {
    const deduped = dedupeKeys(keys);
    if (deduped.length === 0) {
      throw new Error("ApiKeyPool requires at least one key.");
    }

    this.label = options?.label ?? "provider";
    this.options = {
      rateLimitCooldownMs: options?.rateLimitCooldownMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS,
      quotaCooldownMs: options?.quotaCooldownMs ?? DEFAULT_QUOTA_COOLDOWN_MS,
    };
    this.keys = deduped.map((key) => ({ key, disabledUntil: 0 }));
  }

  nextKey(): string | null {
    const now = Date.now();
    const total = this.keys.length;

    for (let i = 0; i < total; i++) {
      const idx = (this.cursor + i) % total;
      const entry = this.keys[idx];
      if (entry.disabledUntil <= now) {
        this.cursor = (idx + 1) % total;
        return entry.key;
      }
    }

    return null;
  }

  async run<T>(fn: (key: string) => Promise<T>): Promise<T> {
    const attempted = new Set<string>();
    const errors: Error[] = [];

    for (let i = 0; i < this.keys.length; i++) {
      const key = this.nextKey();
      if (!key || attempted.has(key)) {
        break;
      }
      attempted.add(key);

      try {
        return await fn(key);
      } catch (err) {
        if (isAbortError(err)) throw err;

        if (err instanceof ImageGenHttpError) {
          const rotation = classifyRotationFromHttpError(err, this.options);
          if (!rotation) {
            throw err;
          }
          if (rotation.disableUntil === "permanent") {
            this.disablePermanently(key);
          } else {
            this.disableUntil(key, rotation.disableUntil);
          }
          errors.push(err);
          continue;
        }

        throw err;
      }
    }

    const retryInMs = this.nextRetryInMs();
    const retryHint = retryInMs !== null ? ` Try again in ~${Math.ceil(retryInMs / 1000)}s.` : "";
    const last = errors.at(-1);
    const lastHint = last ? ` Last error: ${last.message}` : "";
    throw new Error(`All API keys failed for ${this.label}.${retryHint}${lastHint}`);
  }

  private disableUntil(key: string, until: number): void {
    const entry = this.keys.find((e) => e.key === key);
    if (!entry) return;
    entry.disabledUntil = Math.max(entry.disabledUntil, until);
  }

  private disablePermanently(key: string): void {
    const entry = this.keys.find((e) => e.key === key);
    if (!entry) return;
    entry.disabledUntil = Number.POSITIVE_INFINITY;
  }

  private nextRetryInMs(): number | null {
    const now = Date.now();
    let min: number | null = null;
    for (const entry of this.keys) {
      if (!Number.isFinite(entry.disabledUntil) || entry.disabledUntil <= now) {
        continue;
      }
      const delta = entry.disabledUntil - now;
      min = min === null ? delta : Math.min(min, delta);
    }
    return min;
  }
}

const SHARED_POOL_CACHE = new Map<string, ApiKeyPool>();
const SHARED_POOL_CACHE_MAX = 32;

function hashKeys(keys: string[]): string {
  const hash = crypto.createHash("sha256");
  for (const key of keys) {
    hash.update(key);
    hash.update("\n");
  }
  return hash.digest("hex");
}

// Note: This cache intentionally persists for the process lifetime so key cooldown/disable
// state survives across multiple tool invocations. We cap the size defensively in case
// plugin config is updated frequently at runtime.
export function clearSharedApiKeyPoolsForTests(): void {
  SHARED_POOL_CACHE.clear();
}

export function getSharedApiKeyPool(label: string, apiKeys: string[]): ApiKeyPool {
  const cacheKey = `${label}:${hashKeys(apiKeys)}`;
  const existing = SHARED_POOL_CACHE.get(cacheKey);
  if (existing) return existing;
  const created = new ApiKeyPool(apiKeys, { label });
  if (SHARED_POOL_CACHE.size >= SHARED_POOL_CACHE_MAX) {
    const oldest = SHARED_POOL_CACHE.keys().next();
    if (!oldest.done) {
      SHARED_POOL_CACHE.delete(oldest.value);
    }
  }
  SHARED_POOL_CACHE.set(cacheKey, created);
  return created;
}
