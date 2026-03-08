import { describe, expect, it } from "vitest";
import { GeminiProvider } from "./gemini.js";
import { createProvider } from "./index.js";
import { LovartProvider } from "./lovart.js";
import { ModelScopeProvider } from "./modelscope.js";
import { SiliconFlowProvider } from "./siliconflow.js";

describe("createProvider", () => {
  it("creates GeminiProvider for 'gemini'", () => {
    const p = createProvider("gemini", { apiKeys: ["k"] });
    expect(p).toBeInstanceOf(GeminiProvider);
    expect(p.name).toBe("gemini");
  });

  it("creates SiliconFlowProvider for 'siliconflow'", () => {
    const p = createProvider("siliconflow", { apiKeys: ["k"] });
    expect(p).toBeInstanceOf(SiliconFlowProvider);
    expect(p.name).toBe("siliconflow");
  });

  it("creates ModelScopeProvider for 'modelscope'", () => {
    const p = createProvider("modelscope", { apiKeys: ["k"] });
    expect(p).toBeInstanceOf(ModelScopeProvider);
    expect(p.name).toBe("modelscope");
  });

  it("creates LovartProvider for 'lovart'", () => {
    const p = createProvider("lovart", { apiKeys: ["k"] });
    expect(p).toBeInstanceOf(LovartProvider);
    expect(p.name).toBe("lovart");
  });

  it("throws on unknown provider name", () => {
    expect(() =>
      // @ts-expect-error: testing invalid input
      createProvider("unknown", { apiKeys: ["k"] }),
    ).toThrow(/Unknown image-gen provider/);
  });
});
