import "server-only";
import sharp from "sharp";
import {
  MAX_PHOTO_BYTES,
  UploadValidationError,
  type AllowedImageMime,
} from "@/lib/uploads/validate";

export const MAX_IMAGE_INPUT_PIXELS = 40_000_000;

/**
 * Re-encode a validated image with sharp to apply EXIF orientation (.rotate())
 * and strip all embedded metadata (GPS, camera, timestamps) by omitting withMetadata().
 * Rejects corrupt images, oversized pixel dimensions, or outputs exceeding 4 MB.
 */
export async function sanitizeUploadedImage(
  buffer: Uint8Array,
  mime: AllowedImageMime,
): Promise<Uint8Array> {
  let processed: Buffer;

  try {
    const pipeline = sharp(buffer, {
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: "error",
    }).rotate();

    if (mime === "image/jpeg") {
      processed = await pipeline.jpeg().toBuffer();
    } else if (mime === "image/png") {
      processed = await pipeline.png().toBuffer();
    } else {
      processed = await pipeline.webp().toBuffer();
    }
  } catch {
    throw new UploadValidationError(
      "Could not process this image. Please upload another valid JPEG, PNG, or WebP file.",
    );
  }

  if (processed.byteLength <= 0 || processed.byteLength > MAX_PHOTO_BYTES) {
    throw new UploadValidationError(
      "Processed photo must be 4 MB or smaller. Please upload a smaller image.",
    );
  }

  return new Uint8Array(processed);
}
