import { describe, expect, it, vi } from "vitest";
import { ApiKeyPool } from "./api-keys.js";
import { ImageGenHttpError } from "./errors.js";

describe("ApiKeyPool", () => {
  it("round-robins across available keys", () => {
    const pool = new ApiKeyPool(["k1", "k2", "k3"]);
    expect(pool.nextKey()).toBe("k1");
    expect(pool.nextKey()).toBe("k2");
    expect(pool.nextKey()).toBe("k3");
    expect(pool.nextKey()).toBe("k1");
  });

  it("fails over on 401/403 and disables the key permanently", async () => {
    const pool = new ApiKeyPool(["bad-key", "good-key"]);
    const calls: string[] = [];

    const result = await pool.run(async (key) => {
      calls.push(key);
      if (key === "bad-key") {
        throw new ImageGenHttpError("test", 401, "unauthorized");
      }
      return "ok";
    });

    expect(result).toBe("ok");
    expect(calls).toEqual(["bad-key", "good-key"]);
    expect(pool.nextKey()).toBe("good-key");
  });

  it("fails over on 429 and respects retry-after cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const pool = new ApiKeyPool(["rate-limited-key", "good-key"], {
      rateLimitCooldownMs: 60_000,
    });

    const calls: string[] = [];
    const result = await pool.run(async (key) => {
      calls.push(key);
      if (key === "rate-limited-key") {
        throw new ImageGenHttpError("test", 429, "rate limited", { retryAfterMs: 2_000 });
      }
      return "ok";
    });

    expect(result).toBe("ok");
    expect(calls).toEqual(["rate-limited-key", "good-key"]);
    expect(pool.nextKey()).toBe("good-key");

    vi.setSystemTime(new Date("2026-01-01T00:00:03Z"));
    expect(pool.nextKey()).toBe("rate-limited-key");

    vi.useRealTimers();
  });

  it("throws retry hint when all keys are rate-limited", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const pool = new ApiKeyPool(["k1", "k2"]);
    const fn = vi.fn().mockImplementation(async (key: string) => {
      throw new ImageGenHttpError("test", 429, `rate limited for ${key}`, { retryAfterMs: 2_000 });
    });

    const promise = pool.run(fn);
    await expect(promise).rejects.toThrow(/Try again in ~2s/);
    expect(fn).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });

  it("does not rotate on non-HTTP errors", async () => {
    const pool = new ApiKeyPool(["k1", "k2"]);
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(pool.run(fn)).rejects.toThrow("boom");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not rotate on AbortError", async () => {
    const pool = new ApiKeyPool(["k1", "k2"]);
    const fn = vi.fn().mockImplementation(async () => {
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    });
    await expect(pool.run(fn)).rejects.toThrow(/aborted/);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("fails over on 402 with a cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const pool = new ApiKeyPool(["k1", "k2"], { quotaCooldownMs: 5_000 });
    const calls: string[] = [];

    const result = await pool.run(async (key) => {
      calls.push(key);
      if (key === "k1") {
        throw new ImageGenHttpError("test", 402, "payment required");
      }
      return "ok";
    });

    expect(result).toBe("ok");
    expect(calls).toEqual(["k1", "k2"]);

    expect(pool.nextKey()).toBe("k2");
    vi.setSystemTime(new Date("2026-01-01T00:00:06Z"));
    expect(pool.nextKey()).toBe("k1");

    vi.useRealTimers();
  });

  it("does not rotate on 400 prompt token limit errors", async () => {
    const pool = new ApiKeyPool(["k1", "k2"]);
    const fn = vi.fn().mockImplementation(async () => {
      throw new ImageGenHttpError("test", 400, "token limit exceeded for this prompt");
    });
    await expect(pool.run(fn)).rejects.toThrow(/HTTP 400/);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("rotates on 400 invalid api key errors", async () => {
    const pool = new ApiKeyPool(["k1", "k2"], { quotaCooldownMs: 5_000 });
    const fn = vi.fn().mockImplementation(async (key: string) => {
      if (key === "k1") {
        throw new ImageGenHttpError("test", 400, "invalid api key");
      }
      return "ok";
    });
    await expect(pool.run(fn)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
