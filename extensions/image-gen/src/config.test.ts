import { describe, expect, it } from "vitest";
import { resolveImageGenConfig } from "./config.js";

describe("resolveImageGenConfig", () => {
  it("parses valid config with apiKey in provider section", () => {
    const config = resolveImageGenConfig({
      provider: "gemini",
      gemini: { apiKey: "test-key-123" },
    });
    expect(config.provider).toBe("gemini");
    expect(config.gemini.apiKey).toBe("test-key-123");
    expect(config.gemini.model).toBe("gemini-2.0-flash-preview-image-generation");
  });

  it("throws on missing provider", () => {
    expect(() => resolveImageGenConfig({})).toThrow(/Invalid or missing provider/);
  });

  it("throws on unknown provider", () => {
    expect(() => resolveImageGenConfig({ provider: "dall-e" })).toThrow(
      /Invalid or missing provider/,
    );
  });

  it("throws on missing apiKey when no env var set", () => {
    expect(() => resolveImageGenConfig({ provider: "siliconflow" })).toThrow(/Missing API key/);
  });

  it("falls back to environment variable for apiKey", () => {
    const prev = process.env.GEMINI_API_KEY;
    try {
      process.env.GEMINI_API_KEY = "env-key-456";
      const config = resolveImageGenConfig({
        provider: "gemini",
      });
      expect(config.gemini.apiKey).toBe("env-key-456");
    } finally {
      if (prev === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prev;
      }
    }
  });

  it("pluginConfig apiKey takes precedence over env var", () => {
    const prev = process.env.GEMINI_API_KEY;
    try {
      process.env.GEMINI_API_KEY = "env-key";
      const config = resolveImageGenConfig({
        provider: "gemini",
        gemini: { apiKey: "config-key" },
      });
      expect(config.gemini.apiKey).toBe("config-key");
    } finally {
      if (prev === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prev;
      }
    }
  });

  it("fills default values for siliconflow", () => {
    const config = resolveImageGenConfig({
      provider: "siliconflow",
      siliconflow: { apiKey: "sf-key" },
    });
    expect(config.siliconflow.model).toBe("stabilityai/stable-diffusion-3-5-large");
    expect(config.siliconflow.baseUrl).toBe("https://api.siliconflow.cn/v1");
  });

  it("fills default model for modelscope", () => {
    const config = resolveImageGenConfig({
      provider: "modelscope",
      modelscope: { apiKey: "ms-key" },
    });
    expect(config.modelscope.model).toBe("wanx-v1");
  });

  it("throws when pluginConfig is undefined", () => {
    expect(() => resolveImageGenConfig(undefined)).toThrow(/config is required/);
  });
});
