import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LovartProvider } from "./lovart.js";

describe("LovartProvider polling", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    vi.useRealTimers();
  });

  it("does not resubmit a new task when polling is rate-limited", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-image-gen-"));
    const submitCalls: string[] = [];
    const pollCounts = new Map<string, number>();
    const downloaded: string[] = [];

    fetchMock.mockImplementation(async (url, init) => {
      const u = String(url);
      const auth = (init as { headers?: Record<string, string> } | undefined)?.headers
        ?.Authorization;

      if (u.endsWith("/api/v1/task")) {
        submitCalls.push(u);
        const taskId = submitCalls.length === 1 ? "t1" : "t2";
        expect(auth).toBe(submitCalls.length === 1 ? "Bearer k1" : "Bearer k2");
        return new Response(JSON.stringify({ data: { task_id: taskId } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (u.includes("/api/v1/task/")) {
        const taskId = u.split("/").pop() ?? "unknown";
        const count = (pollCounts.get(taskId) ?? 0) + 1;
        pollCounts.set(taskId, count);

        if (taskId === "t1" && count === 1) {
          return new Response("rate limited", { status: 429, headers: { "Retry-After": "1" } });
        }

        return new Response(
          JSON.stringify({
            data: { status: "completed", images: [{ url: `https://example.com/${taskId}.png` }] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (u.startsWith("https://example.com/")) {
        downloaded.push(u);
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }

      throw new Error(`unexpected fetch: ${u}`);
    });

    const provider = new LovartProvider({ apiKeys: ["k1", "k2"] });
    const promise = provider.generate({ prompt: "test", outputDir: tmpDir, count: 1 });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(submitCalls).toHaveLength(1);
    expect(pollCounts.has("t2")).toBe(false);
    expect(downloaded).toEqual(["https://example.com/t1.png"]);
    expect(result.images).toHaveLength(1);
    await expect(fs.stat(result.images[0].filePath)).resolves.toBeTruthy();
  });
});
