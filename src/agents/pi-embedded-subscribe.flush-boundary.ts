export type EmbeddedFlushBoundaryParams = {
  flushBlockReplyBuffer: () => void;
  onBlockReplyFlush?: () => void | Promise<void>;
};

export async function flushBlockReplyBoundaryAndWait(
  params: EmbeddedFlushBoundaryParams,
): Promise<void> {
  params.flushBlockReplyBuffer();
  if (params.onBlockReplyFlush) {
    await params.onBlockReplyFlush();
  }
}

export function flushBlockReplyBoundaryFireAndForget(params: EmbeddedFlushBoundaryParams): void {
  params.flushBlockReplyBuffer();
  void params.onBlockReplyFlush?.();
}
