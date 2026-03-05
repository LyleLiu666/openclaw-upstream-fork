import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AgentToolResult } from "@mariozechner/pi-agent-core";
import { Type } from "@sinclair/typebox";
import type { OpenClawConfig } from "openclaw/plugin-sdk";
import { loadOutboundMediaFromUrl } from "openclaw/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import { extractToolResultMediaPaths } from "../../../../src/agents/pi-embedded-subscribe.tools.js";
import { createOpenClawReadTool } from "../../../../src/agents/pi-tools.read.js";
import type { AnyAgentTool } from "../../../../src/agents/pi-tools.types.js";
import { deliverMattermostReplyPayload } from "./reply-delivery.js";

describe("Mattermost media pipeline (integration)", () => {
  it("materializes read image → MEDIA: path → deliver → loadOutboundMediaFromUrl", async () => {
    const previousStateDir = process.env.OPENCLAW_STATE_DIR;
    const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-mm-media-"));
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

      const wrappedRead = createOpenClawReadTool(baseRead);
      const toolResult = await wrappedRead.execute("tc-read-image", {
        path: "photo.png",
        limit: 1,
      });
      const mediaPaths = extractToolResultMediaPaths(toolResult);
      expect(mediaPaths).toHaveLength(1);
      const mediaPath = mediaPaths[0] ?? "";
      expect(mediaPath).toContain(path.join(stateDir, "media", "outbound"));

      const sendMessage = vi.fn(
        async (
          _to: string,
          _text: string,
          opts: { mediaUrl?: string; mediaLocalRoots?: readonly string[] },
        ) => {
          expect(opts.mediaUrl).toBe(mediaPath);
          expect(opts.mediaLocalRoots).toEqual(
            expect.arrayContaining([path.join(stateDir, "workspace-agent-1")]),
          );

          const loaded = await loadOutboundMediaFromUrl(opts.mediaUrl ?? "", {
            mediaLocalRoots: opts.mediaLocalRoots,
          });
          expect(loaded.kind).toBe("image");
          expect(loaded.buffer.byteLength).toBeGreaterThan(0);
        },
      );

      const core = {
        channel: {
          text: {
            convertMarkdownTables: vi.fn((text: string) => text),
            resolveChunkMode: vi.fn(() => "length"),
            chunkMarkdownTextWithMode: vi.fn((text: string) => [text]),
          },
        },
      } as any;

      const cfg = {} satisfies OpenClawConfig;

      await deliverMattermostReplyPayload({
        core,
        cfg,
        payload: { text: "caption", mediaUrl: mediaPath },
        to: "channel:town-square",
        accountId: "default",
        agentId: "agent-1",
        replyToId: "root-post",
        textLimit: 4000,
        tableMode: "off",
        sendMessage,
      });

      expect(sendMessage).toHaveBeenCalledTimes(1);
    } finally {
      if (previousStateDir === undefined) {
        delete process.env.OPENCLAW_STATE_DIR;
      } else {
        process.env.OPENCLAW_STATE_DIR = previousStateDir;
      }
      await fs.rm(stateDir, { recursive: true, force: true });
    }
  });
});
