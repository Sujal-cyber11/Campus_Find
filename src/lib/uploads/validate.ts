import { detectImageType, type DetectedImageType } from "@/lib/uploads/magic-bytes";

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export type SafeImageExtension = "jpg" | "png" | "webp";

export interface ValidatedUpload {
  buffer: Uint8Array;
  ext: SafeImageExtension;
  mime: AllowedImageMime;
}

const TYPE_METADATA: Record<
  DetectedImageType,
  { mime: AllowedImageMime; ext: SafeImageExtension }
> = {
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
};

/**
 * Thrown when an uploaded image fails size, MIME, or magic-byte checks.
 */
export class UploadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadValidationError";
  }
}

function isAllowedMime(mime: string): mime is AllowedImageMime {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

/**
 * Validate a photo file by size, declared MIME type, and actual magic bytes.
 * Client filenames are completely ignored; extension and MIME come from the detected format.
 */
export async function validateImageUpload(file: File): Promise<ValidatedUpload> {
  if (file.size <= 0) {
    throw new UploadValidationError("Please choose a non-empty image file.");
  }

  if (file.size > MAX_PHOTO_BYTES) {
    throw new UploadValidationError("Photo must be 4 MB or smaller.");
  }

  const declaredMime = file.type.trim().toLowerCase();
  if (!isAllowedMime(declaredMime)) {
    throw new UploadValidationError("Only JPEG, PNG, and WebP images are supported.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = new Uint8Array(arrayBuffer);

  if (buffer.byteLength <= 0) {
    throw new UploadValidationError("Please choose a non-empty image file.");
  }

  if (buffer.byteLength > MAX_PHOTO_BYTES) {
    throw new UploadValidationError("Photo must be 4 MB or smaller.");
  }

  const detectedType = detectImageType(buffer);
  if (!detectedType) {
    throw new UploadValidationError(
      "The file contents do not match a valid JPEG, PNG, or WebP image.",
    );
  }

  const metadata = TYPE_METADATA[detectedType];
  if (metadata.mime !== declaredMime) {
    throw new UploadValidationError(
      "The file type does not match the image contents. Please upload a valid JPEG, PNG, or WebP file.",
    );
  }

  return {
    buffer,
    ext: metadata.ext,
    mime: metadata.mime,
  };
}
