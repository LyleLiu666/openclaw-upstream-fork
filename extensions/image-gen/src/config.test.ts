import { describe, expect, it } from "vitest";
import { resolveImageGenConfig } from "./config.js";

describe("resolveImageGenConfig", () => {
  it("supports comma/newline-separated apiKey strings", () => {
    const cfg = resolveImageGenConfig({
      provider: "modelscope",
      modelscope: { apiKey: "k1, k2\nk3" },
    });

    expect(cfg.provider).toBe("modelscope");
    expect(cfg.modelscope.apiKeys).toEqual(["k1", "k2", "k3"]);
  });

  it("falls back to env var list when config keys are missing", () => {
    const prev = process.env.DASHSCOPE_API_KEY;
    process.env.DASHSCOPE_API_KEY = "e1,e2";

    try {
      const cfg = resolveImageGenConfig({
        provider: "modelscope",
        modelscope: { model: "wanx-v1" },
      });
      expect(cfg.modelscope.apiKeys).toEqual(["e1", "e2"]);
    } finally {
      process.env.DASHSCOPE_API_KEY = prev;
    }
  });
});
