export class ImageGenHttpError extends Error {
  readonly provider: string;
  readonly status: number;
  readonly bodyText: string;
  readonly retryAfterMs?: number;

  constructor(
    provider: string,
    status: number,
    bodyText: string,
    options?: { retryAfterMs?: number },
  ) {
    const clean = bodyText.trim();
    const truncated = clean.length > 800 ? `${clean.slice(0, 800)}…` : clean;
    super(`${provider} HTTP ${status}${truncated ? `: ${truncated}` : ""}`);
    this.name = "ImageGenHttpError";
    this.provider = provider;
    this.status = status;
    this.bodyText = clean;
    this.retryAfterMs = options?.retryAfterMs;
  }
}
