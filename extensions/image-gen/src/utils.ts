import fs from "node:fs/promises";
import path from "node:path";

/**
 * Decode a base64 string and write the resulting bytes to a file.
 * Automatically strips common data URI prefixes like "data:image/png;base64," if present.
 */
export async function saveBase64Image(base64: string, filePath: string): Promise<void> {
  const cleanBase64 = base64.replace(/^data:image\/[a-zA-Z0-9\+\-\.]+;base64,/, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
}

/**
 * Download an image from a URL and save to a local file.
 */
export async function downloadImage(
  url: string,
  filePath: string,
  options?: { signal?: AbortSignal },
): Promise<void> {
  const res = await fetch(url, { signal: options?.signal });
  if (!res.ok) {
    throw new Error(`Failed to download image: ${res.status} ${res.statusText}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
}

/**
 * Generate a unique output file path based on timestamp.
 * If `hint` is provided, it relies exactly on `hint` (with extension appended if missing).
 * If `index` is provided, it is automatically appended to avoid overwriting files in multi-image batches.
 */
export function generateOutputPath(
  outputDir: string,
  hint?: string,
  ext = ".png",
  index?: number,
): string {
  const suffixStr = index !== undefined ? `-${index}` : "";

  if (hint) {
    // Basic sanitization to prevent directory traversal
    const safeHint = path.basename(hint);
    const parsed = path.parse(safeHint);

    // Retain provided extension if any, otherwise default
    const extension = parsed.ext || ext;
    const finalName = `${parsed.name}${suffixStr}${extension}`;
    return path.join(outputDir, finalName);
  }

  const ts = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "-").replace("Z", "");
  const randomStr = Math.random().toString(36).slice(2, 8);
  const filename = `${ts}-${randomStr}${suffixStr}${ext}`;
  return path.join(outputDir, filename);
}
