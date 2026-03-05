import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AgentToolResult } from "@mariozechner/pi-agent-core";
import { Type } from "@sinclair/typebox";
import { describe, expect, it, vi } from "vitest";
import { createOpenClawReadTool } from "./pi-tools.read.js";
import type { AnyAgentTool } from "./pi-tools.types.js";

describe("createOpenClawReadTool (image media path)", () => {
  it("materializes read image blocks into outbound MEDIA paths", async () => {
    const prevStateDir = process.env.OPENCLAW_STATE_DIR;
    const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-read-image-"));
    process.env.OPENCLAW_STATE_DIR = stateDir;

    try {
      const pngBase64 =
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/P3Q+YQAAAABJRU5ErkJggg==";

      const readResult: AgentToolResult<unknown> = {
        content: [
          { type: "text" as const, text: "Read image file [image/png]" },
          { type: "image" as const, data: pngBase64, mimeType: "image/png" },
        ],
        details: {},
      };

      const baseRead = {
        name: "read",
        label: "read",
        description: "test read",
        parameters: Type.Object({
          path: Type.String(),
          offset: Type.Optional(Type.Number()),
          limit: Type.Optional(Type.Number()),
        }),
        execute: vi.fn(async () => readResult),
      } as unknown as AnyAgentTool;

      const wrapped = createOpenClawReadTool(baseRead);
      const result = await wrapped.execute("tc-read-image", { path: "photo.png", limit: 1 });

      const content = Array.isArray(result.content) ? result.content : [];
      const textBlock = content.find((b): b is { type: "text"; text: string } =>
        Boolean(b && typeof b === "object" && (b as { type?: unknown }).type === "text"),
      );
      expect(textBlock?.text).toContain("MEDIA:");

      const details = (result as { details?: unknown }).details as { path?: string } | undefined;
      expect(details?.path).toBeDefined();
      expect(details?.path).toContain(path.join(stateDir, "media", "outbound"));

      const savedPath = details?.path ?? "";
      expect(savedPath).toContain(`${path.sep}photo---`);
      await expect(fs.stat(savedPath)).resolves.toBeDefined();
    } finally {
      if (prevStateDir === undefined) {
        delete process.env.OPENCLAW_STATE_DIR;
      } else {
        process.env.OPENCLAW_STATE_DIR = prevStateDir;
      }
      await fs.rm(stateDir, { recursive: true, force: true });
    }
  });
});
