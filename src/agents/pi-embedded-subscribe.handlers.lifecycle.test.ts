import { describe, expect, it, vi } from "vitest";
import { createInlineCodeState } from "../markdown/code-spans.js";
import { handleAgentEnd } from "./pi-embedded-subscribe.handlers.lifecycle.js";
import type { EmbeddedPiSubscribeContext } from "./pi-embedded-subscribe.handlers.types.js";

vi.mock("../infra/agent-events.js", () => ({
  emitAgentEvent: vi.fn(),
}));

function createContext(
  lastAssistant: unknown,
  overrides?: {
    pendingCompactionRetry?: number;
    onAgentEvent?: (event: unknown) => void;
    onBlockReplyFlush?: () => void | Promise<void>;
  },
): EmbeddedPiSubscribeContext & {
  flushBlockReplyBuffer: ReturnType<typeof vi.fn>;
} {
  const flushBlockReplyBuffer = vi.fn();
  return {
    params: {
      runId: "run-1",
      config: {},
      sessionKey: "agent:main:main",
      onAgentEvent: overrides?.onAgentEvent,
      onBlockReplyFlush: overrides?.onBlockReplyFlush,
    },
    state: {
      lastAssistant: lastAssistant as EmbeddedPiSubscribeContext["state"]["lastAssistant"],
      pendingCompactionRetry: overrides?.pendingCompactionRetry ?? 0,
      blockState: {
        thinking: true,
        final: true,
        inlineCode: createInlineCodeState(),
      },
    },
    log: {
      debug: vi.fn(),
      warn: vi.fn(),
    },
    flushBlockReplyBuffer,
    resolveCompactionRetry: vi.fn(),
    maybeResolveCompactionWait: vi.fn(),
  } as unknown as EmbeddedPiSubscribeContext & {
    flushBlockReplyBuffer: ReturnType<typeof vi.fn>;
  };
}

describe("handleAgentEnd", () => {
  it("logs the resolved error message when run ends with assistant error", () => {
    const onAgentEvent = vi.fn();
    const ctx = createContext(
      {
        role: "assistant",
        stopReason: "error",
        errorMessage: "connection refused",
        content: [{ type: "text", text: "" }],
      },
      { onAgentEvent },
    );

    handleAgentEnd(ctx);

    const warn = vi.mocked(ctx.log.warn);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("runId=run-1");
    expect(warn.mock.calls[0]?.[0]).toContain("error=connection refused");
    expect(onAgentEvent).toHaveBeenCalledWith({
      stream: "lifecycle",
      data: {
        phase: "error",
        error: "connection refused",
      },
    });
  });

  it("keeps non-error run-end logging on debug only", () => {
    const ctx = createContext(undefined);

    handleAgentEnd(ctx);

    expect(ctx.log.warn).not.toHaveBeenCalled();
    expect(ctx.log.debug).toHaveBeenCalledWith("embedded run agent end: runId=run-1 isError=false");
  });

  it("flushes the buffered block reply before triggering the delivery flush callback", () => {
    const onBlockReplyFlush = vi.fn();
    const ctx = createContext(undefined, { onBlockReplyFlush });

    handleAgentEnd(ctx);

    expect(ctx.flushBlockReplyBuffer).toHaveBeenCalledTimes(1);
    expect(onBlockReplyFlush).toHaveBeenCalledTimes(1);
    expect(ctx.flushBlockReplyBuffer.mock.invocationCallOrder[0]).toBeLessThan(
      onBlockReplyFlush.mock.invocationCallOrder[0],
    );
  });

  it("resolves pending compaction retries instead of finalizing compaction wait", () => {
    const onBlockReplyFlush = vi.fn();
    const ctx = createContext(undefined, {
      pendingCompactionRetry: 2,
      onBlockReplyFlush,
    });

    handleAgentEnd(ctx);

    expect(ctx.flushBlockReplyBuffer).toHaveBeenCalledTimes(1);
    expect(onBlockReplyFlush).toHaveBeenCalledTimes(1);
    expect(ctx.resolveCompactionRetry).toHaveBeenCalledTimes(1);
    expect(ctx.maybeResolveCompactionWait).not.toHaveBeenCalled();
    expect(onBlockReplyFlush.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(ctx.resolveCompactionRetry).mock.invocationCallOrder[0],
    );
  });

  it("finalizes compaction wait only when no compaction retries remain", () => {
    const onBlockReplyFlush = vi.fn();
    const ctx = createContext(undefined, {
      pendingCompactionRetry: 0,
      onBlockReplyFlush,
    });

    handleAgentEnd(ctx);

    expect(ctx.flushBlockReplyBuffer).toHaveBeenCalledTimes(1);
    expect(onBlockReplyFlush).toHaveBeenCalledTimes(1);
    expect(ctx.resolveCompactionRetry).not.toHaveBeenCalled();
    expect(ctx.maybeResolveCompactionWait).toHaveBeenCalledTimes(1);
    expect(onBlockReplyFlush.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(ctx.maybeResolveCompactionWait).mock.invocationCallOrder[0],
    );
  });
});
