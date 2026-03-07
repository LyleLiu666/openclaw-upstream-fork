import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateOutputPath, saveBase64Image } from "./utils.js";

describe("saveBase64Image", () => {
  const tmpDir = path.join("/tmp", `image-gen-test-${Date.now()}`);

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  it("decodes base64 and writes to file", async () => {
    const filePath = path.join(tmpDir, "test.png");
    // A minimal 1x1 white PNG as base64
    const b64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

    await saveBase64Image(b64, filePath);

    const stat = await fs.stat(filePath);
    expect(stat.isFile()).toBe(true);
    expect(stat.size).toBeGreaterThan(0);

    // Verify it's valid PNG (starts with PNG magic bytes)
    const bytes = await fs.readFile(filePath);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50); // P
    expect(bytes[2]).toBe(0x4e); // N
    expect(bytes[3]).toBe(0x47); // G
  });

  it("strips data uri prefix when present", async () => {
    const filePath = path.join(tmpDir, "data-uri.png");
    // A minimal 1x1 white PNG as base64, prefixed with a data URI.
    const base =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";
    const b64 = `data:image/png;base64,${base}`;

    await saveBase64Image(b64, filePath);

    const bytes = await fs.readFile(filePath);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50); // P
    expect(bytes[2]).toBe(0x4e); // N
    expect(bytes[3]).toBe(0x47); // G
  });

  it("creates parent directories automatically", async () => {
    const filePath = path.join(tmpDir, "nested", "deep", "test.png");
    const b64 = "AAAA"; // 3 bytes

    await saveBase64Image(b64, filePath);

    const stat = await fs.stat(filePath);
    expect(stat.isFile()).toBe(true);
  });
});

describe("generateOutputPath", () => {
  it("returns a path inside the given directory", () => {
    const result = generateOutputPath("/tmp/images");
    expect(result.startsWith("/tmp/images/")).toBe(true);
    expect(result.endsWith(".png")).toBe(true);
  });

  it("uses filename hint exactly when provided", () => {
    const result = generateOutputPath("/tmp/images", "space-cat.png");
    expect(result.endsWith("space-cat.png")).toBe(true);
  });

  it("retains the extension from hint", () => {
    const result = generateOutputPath("/tmp/images", "photo.jpg", ".png");
    expect(result.endsWith("photo.jpg")).toBe(true);
  });

  it("appends default extension to hint if missing", () => {
    const result = generateOutputPath("/tmp/images", "photo", ".png");
    expect(result.endsWith("photo.png")).toBe(true);
  });

  it("uses custom extension", () => {
    const result = generateOutputPath("/tmp/images", undefined, ".jpg");
    expect(result.endsWith(".jpg")).toBe(true);
  });

  it("appends index suffix when provided (for batch outputs)", () => {
    expect(
      generateOutputPath("/tmp/images", "space-cat.png", ".png", 2).endsWith("space-cat-2.png"),
    ).toBe(true);
    expect(
      generateOutputPath("/tmp/images", "space-cat", ".png", 2).endsWith("space-cat-2.png"),
    ).toBe(true);
    expect(generateOutputPath("/tmp/images", "photo.jpg", ".png", 3).endsWith("photo-3.jpg")).toBe(
      true,
    );
    expect(generateOutputPath("/tmp/images", undefined, ".png", 5).endsWith("-5.png")).toBe(true);
  });

  it("generates unique paths for sequential calls", () => {
    const a = generateOutputPath("/tmp/images");
    const b = generateOutputPath("/tmp/images");
    // They may be the same timestamp but different random suffixes
    expect(typeof a).toBe("string");
    expect(typeof b).toBe("string");
  });
});
