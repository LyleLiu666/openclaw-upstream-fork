import type { SsrFPolicy } from "openclaw/plugin-sdk";

type MattermostMediaKind = "image" | "audio" | "video" | "document" | "unknown";

type FetchRemoteMediaArgs = {
  url: string;
  requestInit?: RequestInit;
  filePathHint?: string;
  maxBytes?: number;
  ssrfPolicy?: SsrFPolicy;
};

type FetchedRemoteMedia = {
  buffer: Buffer;
  contentType?: string;
};

type SaveMediaBufferResult = {
  path: string;
  contentType?: string;
};

type LoadWebMediaResult = {
  buffer: Buffer;
  contentType?: string;
  kind: MattermostMediaKind;
};

type MattermostInboundMediaDeps = {
  fetchRemoteMedia: (args: FetchRemoteMediaArgs) => Promise<FetchedRemoteMedia>;
  saveMediaBuffer: (
    buffer: Buffer,
    contentType: string | undefined,
    bucket: "inbound",
    maxBytes: number,
  ) => Promise<SaveMediaBufferResult>;
  loadWebMedia: (
    mediaUrl: string,
    maxBytesOrOptions?: number | { maxBytes?: number },
  ) => Promise<LoadWebMediaResult>;
  mediaKindFromMime: (mime?: string | null) => MattermostMediaKind;
};

export type MattermostInboundMediaResult = {
  path: string;
  contentType?: string;
  kind: MattermostMediaKind;
};

export const MATTERMOST_INBOUND_IMAGE_MAX_BYTES = Math.floor(2.5 * 1024 * 1024);

function resolveMattermostHostname(baseUrl: string): string | undefined {
  try {
    const hostname = new URL(baseUrl).hostname.trim().toLowerCase();
    return hostname || undefined;
  } catch {
    return undefined;
  }
}

export function resolveMattermostMediaSsrfPolicy(baseUrl: string): SsrFPolicy | undefined {
  const hostname = resolveMattermostHostname(baseUrl);
  if (!hostname) {
    return undefined;
  }
  return {
    allowedHostnames: [hostname],
    hostnameAllowlist: [hostname],
  };
}

export async function downloadMattermostInboundMedia(params: {
  apiBaseUrl: string;
  token: string;
  fileId: string;
  mediaMaxBytes: number;
  imageMaxBytes?: number;
  ssrfPolicy?: SsrFPolicy;
  deps: MattermostInboundMediaDeps;
}): Promise<MattermostInboundMediaResult> {
  const imageMaxBytes = Math.max(
    1,
    Math.floor(
      Math.min(params.imageMaxBytes ?? MATTERMOST_INBOUND_IMAGE_MAX_BYTES, params.mediaMaxBytes),
    ),
  );
  const fetched = await params.deps.fetchRemoteMedia({
    url: `${params.apiBaseUrl}/files/${params.fileId}`,
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.token}`,
      },
    },
    filePathHint: params.fileId,
    maxBytes: params.mediaMaxBytes,
    ssrfPolicy: params.ssrfPolicy,
  });
  let saved = await params.deps.saveMediaBuffer(
    fetched.buffer,
    fetched.contentType ?? undefined,
    "inbound",
    params.mediaMaxBytes,
  );
  let contentType = saved.contentType ?? fetched.contentType ?? undefined;
  let kind = params.deps.mediaKindFromMime(contentType);

  if (kind === "image" && fetched.buffer.byteLength > imageMaxBytes) {
    const optimized = await params.deps.loadWebMedia(saved.path, {
      maxBytes: imageMaxBytes,
    });
    saved = await params.deps.saveMediaBuffer(
      optimized.buffer,
      optimized.contentType ?? contentType,
      "inbound",
      params.mediaMaxBytes,
    );
    contentType = saved.contentType ?? optimized.contentType ?? contentType;
    kind = params.deps.mediaKindFromMime(contentType);
  }

  return {
    path: saved.path,
    contentType,
    kind,
  };
}
