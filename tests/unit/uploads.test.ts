import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { detectImageType } from "@/lib/uploads/magic-bytes";
import {
  buildReportPhotoPath,
  getBucketForCategory,
  PRIVATE_PHOTO_BUCKET,
  PUBLIC_PHOTO_BUCKET,
} from "@/lib/uploads/storage";
import {
  MAX_PHOTO_BYTES,
  UploadValidationError,
  validateImageUpload,
} from "@/lib/uploads/validate";

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("detectImageType", () => {
  it("detects valid JPEG, PNG, and WebP magic bytes", () => {
    expect(detectImageType(JPEG_HEADER)).toBe("jpeg");
    expect(detectImageType(PNG_HEADER)).toBe("png");
    expect(detectImageType(WEBP_HEADER)).toBe("webp");
  });

  it("rejects html, svg, zip, empty, and truncated headers", () => {
    const encoder = new TextEncoder();
    expect(detectImageType(encoder.encode("<html><body>hi</body></html>"))).toBeNull();
    expect(detectImageType(encoder.encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(detectImageType(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBeNull();
    expect(detectImageType(new Uint8Array([]))).toBeNull();
    expect(detectImageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(detectImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00]))).toBeNull();
  });
});

describe("validateImageUpload", () => {
  it("accepts a valid image whose declared MIME matches its magic bytes", async () => {
    const file = new File([JPEG_HEADER], "evil../../../name.exe", {
      type: "image/jpeg",
    });

    const result = await validateImageUpload(file);
    expect(result.ext).toBe("jpg");
    expect(result.mime).toBe("image/jpeg");
    expect(result.buffer.byteLength).toBe(JPEG_HEADER.byteLength);

    const pngResult = await validateImageUpload(
      new File([PNG_HEADER], "scan.png", { type: "image/png" }),
    );
    expect(pngResult.ext).toBe("png");
    expect(pngResult.mime).toBe("image/png");

    const webpResult = await validateImageUpload(
      new File([WEBP_HEADER], "pic.webp", { type: "image/webp" }),
    );
    expect(webpResult.ext).toBe("webp");
    expect(webpResult.mime).toBe("image/webp");
  });

  it("accepts exact 4 MB boundary and rejects unsupported MIME types", async () => {
    const exactLimit = new Uint8Array(MAX_PHOTO_BYTES);
    exactLimit.set(JPEG_HEADER, 0);
    const okResult = await validateImageUpload(
      new File([exactLimit], "exact.jpg", { type: "image/jpeg" }),
    );
    expect(okResult.buffer.byteLength).toBe(MAX_PHOTO_BYTES);

    const gifMime = new File([PNG_HEADER], "anim.gif", { type: "image/gif" });
    await expect(validateImageUpload(gifMime)).rejects.toThrow(
      UploadValidationError,
    );

    const missingMime = new File([JPEG_HEADER], "no-type.jpg", { type: "" });
    await expect(validateImageUpload(missingMime)).rejects.toThrow(
      UploadValidationError,
    );
  });

  it("rejects zero-byte files", async () => {
    const emptyFile = new File([], "empty.jpg", { type: "image/jpeg" });
    await expect(validateImageUpload(emptyFile)).rejects.toThrow(
      UploadValidationError,
    );
  });

  it("rejects files larger than 4 MB (4 MB + 1 byte)", async () => {
    const oversized = new Uint8Array(MAX_PHOTO_BYTES + 1);
    oversized.set(PNG_HEADER, 0);
    const bigFile = new File([oversized], "big.png", { type: "image/png" });

    await expect(validateImageUpload(bigFile)).rejects.toThrow(
      "Photo must be 4 MB or smaller.",
    );
  });

  it("rejects declared MIME and magic-byte mismatches", async () => {
    const disguisedPng = new File([PNG_HEADER], "photo.jpg", {
      type: "image/jpeg",
    });
    await expect(validateImageUpload(disguisedPng)).rejects.toThrow(
      UploadValidationError,
    );

    const svgDisguised = new File(
      [new TextEncoder().encode("<svg></svg>")],
      "icon.webp",
      { type: "image/webp" },
    );
    await expect(validateImageUpload(svgDisguised)).rejects.toThrow(
      UploadValidationError,
    );
  });
});

describe("storage path and bucket helpers", () => {
  it("routes sensitive categories to the private bucket and others to public", () => {
    expect(getBucketForCategory("id_card")).toBe(PRIVATE_PHOTO_BUCKET);
    expect(getBucketForCategory("wallet_cards")).toBe(PRIVATE_PHOTO_BUCKET);
    expect(getBucketForCategory("electronics")).toBe(PUBLIC_PHOTO_BUCKET);
    expect(getBucketForCategory("keys")).toBe(PUBLIC_PHOTO_BUCKET);
  });

  it("builds an owner-prefixed UUID path without any client filename", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const reportId = "22222222-2222-4222-8222-222222222222";
    const path = buildReportPhotoPath(userId, reportId, "png");

    expect(path.startsWith(`${userId}/${reportId}/`)).toBe(true);
    expect(path.endsWith(".png")).toBe(true);
    expect(path).toMatch(
      /^11111111-1111-4111-8111-111111111111\/22222222-2222-4222-8222-222222222222\/[0-9a-f-]{36}\.png$/i,
    );
  });
});
