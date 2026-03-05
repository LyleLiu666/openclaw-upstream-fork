export type TextContentBlockLike = { type: "text"; text: string };
export type ImageContentBlockLike = { type: "image"; data: string; mimeType: string };

export function isTextContentBlockLike(block: unknown): block is TextContentBlockLike {
  if (!block || typeof block !== "object") {
    return false;
  }
  const rec = block as { type?: unknown; text?: unknown };
  return rec.type === "text" && typeof rec.text === "string";
}

export function isImageContentBlockLike(block: unknown): block is ImageContentBlockLike {
  if (!block || typeof block !== "object") {
    return false;
  }
  const rec = block as { type?: unknown; data?: unknown; mimeType?: unknown };
  return rec.type === "image" && typeof rec.data === "string" && typeof rec.mimeType === "string";
}

export function collectTextContentBlocks(content: unknown): string[] {
  if (!Array.isArray(content)) {
    return [];
  }
  const parts: string[] = [];
  for (const block of content) {
    if (!isTextContentBlockLike(block)) {
      continue;
    }
    parts.push(block.text);
  }
  return parts;
}
