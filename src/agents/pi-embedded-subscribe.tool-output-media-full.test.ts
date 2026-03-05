import { describe, expect, it, vi } from "vitest";
import { createSubscribedSessionHarness } from "./pi-embedded-subscribe.e2e-harness.js";

describe("subscribeEmbeddedPiSession tool output media (full verbose)", () => {
  it("extracts MEDIA directives from fenced tool output", async () => {
    const onToolResult = vi.fn();

    const toolHarness = createSubscribedSessionHarness({
      runId: "run-tool-media-full",
      verboseLevel: "full",
      onToolResult,
    });

    toolHarness.emit({
      type: "tool_execution_start",
      toolName: "browser",
      toolCallId: "tool-browser-1",
      args: { action: "snapshot", targetUrl: "https://example.com" },
    });

    await Promise.resolve();

    expect(onToolResult).toHaveBeenCalledTimes(1);

    toolHarness.emit({
      type: "tool_execution_end",
      toolName: "browser",
      toolCallId: "tool-browser-1",
      isError: false,
      result: {
        content: [{ type: "text", text: "MEDIA:/tmp/screenshot.png" }],
      },
    });

    await Promise.resolve();

    expect(onToolResult).toHaveBeenCalledTimes(2);
    const payload = onToolResult.mock.calls[1]?.[0] as { text?: string; mediaUrls?: string[] };
    expect(payload.mediaUrls).toEqual(["/tmp/screenshot.png"]);
    expect(payload.text).toContain("```txt");
    expect(payload.text).not.toContain("/tmp/screenshot.png");
  });
});
