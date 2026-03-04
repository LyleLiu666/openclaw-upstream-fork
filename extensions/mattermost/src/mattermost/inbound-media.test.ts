import type { SsrFPolicy } from "openclaw/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  MATTERMOST_INBOUND_IMAGE_MAX_BYTES,
  downloadMattermostInboundMedia,
  resolveMattermostMediaSsrfPolicy,
} from "./inbound-media.js";

function kindFromMime(mime?: string | null): "image" | "document" | "unknown" {
  if (!mime) {
    return "unknown";
  }
  if (mime.startsWith("image/")) {
    return "image";
  }
  if (mime.startsWith("application/")) {
    return "document";
  }
  return "unknown";
}

describe("resolveMattermostMediaSsrfPolicy", () => {
  it("allowlists the configured Mattermost host for private-network fetches", () => {
    expect(resolveMattermostMediaSsrfPolicy("http://192.168.1.5:8065")).toEqual({
      allowedHostnames: ["192.168.1.5"],
      hostnameAllowlist: ["192.168.1.5"],
    });
  });

  it("returns undefined for invalid URLs", () => {
    expect(resolveMattermostMediaSsrfPolicy("not-a-url")).toBeUndefined();
  });
});

describe("downloadMattermostInboundMedia", () => {
  it("compresses oversized inbound images to <=2.5MB before returning media path", async () => {
    const ssrfPolicy: SsrFPolicy = {
      allowedHostnames: ["mattermost.internal"],
      hostnameAllowlist: ["mattermost.internal"],
    };
    const fetchRemoteMedia = vi.fn().mockResolvedValue({
      buffer: Buffer.alloc(MATTERMOST_INBOUND_IMAGE_MAX_BYTES + 1024),
      contentType: "image/png",
    });
    const saveMediaBuffer = vi
      .fn()
      .mockResolvedValueOnce({ path: "/tmp/inbound-orig", contentType: "image/png" })
      .mockResolvedValueOnce({ path: "/tmp/inbound-compressed", contentType: "image/jpeg" });
    const loadWebMedia = vi.fn().mockResolvedValue({
      buffer: Buffer.alloc(MATTERMOST_INBOUND_IMAGE_MAX_BYTES - 2048),
      contentType: "image/jpeg",
      kind: "image",
    });

    const result = await downloadMattermostInboundMedia({
      apiBaseUrl: "https://mattermost.internal/api/v4",
      token: "bot-token",
      fileId: "file-1",
      mediaMaxBytes: 8 * 1024 * 1024,
      imageMaxBytes: MATTERMOST_INBOUND_IMAGE_MAX_BYTES,
      ssrfPolicy,
      deps: {
        fetchRemoteMedia,
        saveMediaBuffer,
        loadWebMedia,
        mediaKindFromMime: kindFromMime,
      },
    });

    expect(fetchRemoteMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://mattermost.internal/api/v4/files/file-1",
        filePathHint: "file-1",
        maxBytes: 8 * 1024 * 1024,
        ssrfPolicy,
        requestInit: {
          headers: {
            Authorization: "Bearer bot-token",
          },
        },
      }),
    );
    expect(loadWebMedia).toHaveBeenCalledWith("/tmp/inbound-orig", {
      maxBytes: MATTERMOST_INBOUND_IMAGE_MAX_BYTES,
    });
    expect(saveMediaBuffer).toHaveBeenNthCalledWith(
      2,
      expect.any(Buffer),
      "image/jpeg",
      "inbound",
      8 * 1024 * 1024,
    );
    expect(result).toEqual({
      path: "/tmp/inbound-compressed",
      contentType: "image/jpeg",
      kind: "image",
    });
  });

  it("keeps small images without recompression", async () => {
    const fetchRemoteMedia = vi.fn().mockResolvedValue({
      buffer: Buffer.alloc(1024),
      contentType: "image/png",
    });
    const saveMediaBuffer = vi.fn().mockResolvedValue({
      path: "/tmp/inbound-small",
      contentType: "image/png",
    });
    const loadWebMedia = vi.fn();

    await downloadMattermostInboundMedia({
      apiBaseUrl: "https://mattermost.example.com/api/v4",
      token: "bot-token",
      fileId: "file-2",
      mediaMaxBytes: 8 * 1024 * 1024,
      imageMaxBytes: MATTERMOST_INBOUND_IMAGE_MAX_BYTES,
      deps: {
        fetchRemoteMedia,
        saveMediaBuffer,
        loadWebMedia,
        mediaKindFromMime: kindFromMime,
      },
    });

    expect(saveMediaBuffer).toHaveBeenCalledTimes(1);
    expect(loadWebMedia).not.toHaveBeenCalled();
  });

  it("does not try to recompress non-image attachments", async () => {
    const fetchRemoteMedia = vi.fn().mockResolvedValue({
      buffer: Buffer.alloc(MATTERMOST_INBOUND_IMAGE_MAX_BYTES + 1024),
      contentType: "application/pdf",
    });
    const saveMediaBuffer = vi.fn().mockResolvedValue({
      path: "/tmp/inbound-pdf",
      contentType: "application/pdf",
    });
    const loadWebMedia = vi.fn();

    const result = await downloadMattermostInboundMedia({
      apiBaseUrl: "https://mattermost.example.com/api/v4",
      token: "bot-token",
      fileId: "file-3",
      mediaMaxBytes: 8 * 1024 * 1024,
      imageMaxBytes: MATTERMOST_INBOUND_IMAGE_MAX_BYTES,
      deps: {
        fetchRemoteMedia,
        saveMediaBuffer,
        loadWebMedia,
        mediaKindFromMime: kindFromMime,
      },
    });

    expect(loadWebMedia).not.toHaveBeenCalled();
    expect(result.kind).toBe("document");
  });
});
