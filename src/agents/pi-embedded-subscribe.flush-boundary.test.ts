import { describe, expect, it, vi } from "vitest";
import {
  flushBlockReplyBoundaryAndWait,
  flushBlockReplyBoundaryFireAndForget,
} from "./pi-embedded-subscribe.flush-boundary.js";

describe("flushBlockReplyBoundaryAndWait", () => {
  it("flushes the buffer before awaiting the flush callback", async () => {
    const order: string[] = [];
    let releaseFlush: (() => void) | undefined;
    const flushBlockReplyBuffer = vi.fn(() => {
      order.push("buffer");
    });
    const onBlockReplyFlush = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          order.push("callback");
          releaseFlush = resolve;
        }),
    );

    const pending = flushBlockReplyBoundaryAndWait({
      flushBlockReplyBuffer,
      onBlockReplyFlush,
    });

    await Promise.resolve();

    expect(order).toEqual(["buffer", "callback"]);
    expect(flushBlockReplyBuffer.mock.invocationCallOrder[0]).toBeLessThan(
      onBlockReplyFlush.mock.invocationCallOrder[0],
    );

    releaseFlush?.();
    await pending;
  });
});

describe("flushBlockReplyBoundaryFireAndForget", () => {
  it("flushes the buffer before starting the flush callback without awaiting it", () => {
    const order: string[] = [];
    let settled = false;
    const flushBlockReplyBuffer = vi.fn(() => {
      order.push("buffer");
    });
    const onBlockReplyFlush = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          order.push("callback");
          queueMicrotask(() => {
            settled = true;
            resolve();
          });
        }),
    );

    flushBlockReplyBoundaryFireAndForget({
      flushBlockReplyBuffer,
      onBlockReplyFlush,
    });

    expect(order).toEqual(["buffer", "callback"]);
    expect(settled).toBe(false);
    expect(flushBlockReplyBuffer.mock.invocationCallOrder[0]).toBeLessThan(
      onBlockReplyFlush.mock.invocationCallOrder[0],
    );
  });
});
