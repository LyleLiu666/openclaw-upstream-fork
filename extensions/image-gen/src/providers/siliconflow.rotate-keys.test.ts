import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SiliconFlowProvider } from "./siliconflow.js";

describe("SiliconFlowProvider api key rotation", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("retries with the next key on 401", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-image-gen-"));

    fetchMock
      .mockResolvedValueOnce(new Response("unauthorized", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ b64_json: "aGVsbG8=" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const provider = new SiliconFlowProvider({
      apiKeys: ["bad-siliconflow-key", "good-siliconflow-key"],
    });
    const result = await provider.generate({ prompt: "test", outputDir: tmpDir, count: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const auth1 = (fetchMock.mock.calls[0]?.[1] as { headers?: Record<string, string> })?.headers
      ?.Authorization;
    const auth2 = (fetchMock.mock.calls[1]?.[1] as { headers?: Record<string, string> })?.headers
      ?.Authorization;
    expect(auth1).toBe("Bearer bad-siliconflow-key");
    expect(auth2).toBe("Bearer good-siliconflow-key");

    expect(result.images).toHaveLength(1);
    await expect(fs.stat(result.images[0].filePath)).resolves.toBeTruthy();
  });
});
