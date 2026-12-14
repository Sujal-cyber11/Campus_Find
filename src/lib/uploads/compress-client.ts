export const MAX_LONG_EDGE_PX = 1600;
export const TARGET_COMPRESSED_BYTES = 1_500_000;
export const SMALL_ORIGINAL_THRESHOLD_BYTES = 800 * 1024;
export const MAX_SERVER_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_PAYLOAD_BYTES = 4_200_000;
export const MULTIPART_OVERHEAD_BYTES = 16 * 1024;
export const MAX_PHOTOS_PER_REPORT = 1;

export const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52] as const;
export const LONG_EDGE_SHRINK_FACTOR = 0.85;
export const MAX_DIMENSION_ATTEMPTS = 4;

const ALLOWED_PASSTHROUGH_MIME: Readonly<Record<string, string>> = {
  "image/jpeg": "campus-photo.jpg",
  "image/png": "campus-photo.png",
  "image/webp": "campus-photo.webp",
};

export const UNSUPPORTED_PHOTO_MESSAGE =
  "This photo format isn't supported. Try a JPEG or PNG photo.";
export const PHOTO_TOO_LARGE_MESSAGE =
  "Photo is still too large after compression. Please remove it and choose a smaller photo.";
export const PAYLOAD_TOO_LARGE_MESSAGE =
  "Total upload size exceeds the 4 MB limit. Please remove the selected photo and choose a smaller one.";

export interface TargetImageSize {
  width: number;
  height: number;
}

export type CompressImageResult =
  | { ok: true; file: File; sizeBytes: number }
  | { ok: false; code: "unsupported" | "too_large"; message: string };

/**
 * Compute target dimensions scaled so the longest edge is at most maxLongEdge,
 * preserving aspect ratio and never upscaling smaller images.
 */
export function computeTargetSize(
  width: number,
  height: number,
  maxLongEdge: number = MAX_LONG_EDGE_PX,
): TargetImageSize {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxLongEdge) ||
    width <= 0 ||
    height <= 0 ||
    maxLongEdge <= 0
  ) {
    return { width: 1, height: 1 };
  }

  const longest = Math.max(width, height);
  if (longest <= maxLongEdge) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }

  const scale = maxLongEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Return the next lower JPEG quality step, or null once at or below the minimum step.
 */
export function nextQualityStep(currentQuality: number): number | null {
  for (const step of QUALITY_STEPS) {
    if (step < currentQuality - 1e-6) {
      return step;
    }
  }
  return null;
}

/**
 * Shrink the longest edge by 15% for fallback resize attempts.
 */
export function shrinkLongEdge(longEdge: number): number {
  if (!Number.isFinite(longEdge) || longEdge <= 1) {
    return 1;
  }
  return Math.max(1, Math.round(longEdge * LONG_EDGE_SHRINK_FACTOR));
}

/**
 * Format a byte count for accessible aria-live photo readiness feedback.
 */
export function formatPhotoSizeLabel(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return "0.1 MB";
  }
  const megabytes = sizeBytes / (1024 * 1024);
  return `${Math.max(0.1, megabytes).toFixed(1)} MB`;
}

/**
 * Estimate total multipart request payload bytes for one photo plus text fields.
 */
export function estimateReportPayloadBytes(
  photoBytes: number,
  textBytes: number,
): number {
  return Math.max(0, photoBytes) + Math.max(0, textBytes) + MULTIPART_OVERHEAD_BYTES;
}

/**
 * Return true when photo plus text fields remain safely below Vercel's 4.5 MB limit.
 */
export function isTotalPayloadWithinLimit(
  photoBytes: number,
  textBytes: number,
): boolean {
  return estimateReportPayloadBytes(photoBytes, textBytes) <= MAX_TOTAL_PAYLOAD_BYTES;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

function buildGenericFallbackFile(file: File): File | null {
  const normalizedMime = file.type.trim().toLowerCase();
  const genericName = ALLOWED_PASSTHROUGH_MIME[normalizedMime];
  if (!genericName) {
    return null;
  }
  if (file.size <= 0 || file.size >= SMALL_ORIGINAL_THRESHOLD_BYTES) {
    return null;
  }
  return new File([file], genericName, { type: normalizedMime });
}

/**
 * Decode, orient, resize, and re-encode a selected image file as JPEG in the browser
 * so phone camera photos shed metadata and fit comfortably under server limits.
 */
export async function compressImageFile(file: File): Promise<CompressImageResult> {
  if (file.size <= 0) {
    return { ok: false, code: "unsupported", message: UNSUPPORTED_PHOTO_MESSAGE };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap !== "function") {
      throw new Error("createImageBitmap unavailable");
    }
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const passthrough = buildGenericFallbackFile(file);
    if (passthrough) {
      return { ok: true, file: passthrough, sizeBytes: passthrough.size };
    }
    return { ok: false, code: "unsupported", message: UNSUPPORTED_PHOTO_MESSAGE };
  }

  try {
    let maxLongEdge = MAX_LONG_EDGE_PX;
    let bestBlob: Blob | null = null;

    for (let attempt = 0; attempt < MAX_DIMENSION_ATTEMPTS; attempt += 1) {
      const target = computeTargetSize(bitmap.width, bitmap.height, maxLongEdge);
      const canvas = document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return { ok: false, code: "unsupported", message: UNSUPPORTED_PHOTO_MESSAGE };
      }

      // Fill transparent PNG/WebP pixels with white before exporting to JPEG.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, target.width, target.height);
      ctx.drawImage(bitmap, 0, 0, target.width, target.height);

      let quality: number | null = QUALITY_STEPS[0];
      while (quality !== null) {
        const blob = await canvasToJpegBlob(canvas, quality);
        if (blob) {
          if (!bestBlob || blob.size < bestBlob.size) {
            bestBlob = blob;
          }
          if (blob.size <= TARGET_COMPRESSED_BYTES) {
            const compressedFile = new File([blob], "campus-photo.jpg", {
              type: "image/jpeg",
            });
            return {
              ok: true,
              file: compressedFile,
              sizeBytes: compressedFile.size,
            };
          }
        }
        quality = nextQualityStep(quality);
      }

      maxLongEdge = shrinkLongEdge(Math.max(target.width, target.height));
    }

    if (bestBlob && bestBlob.size <= MAX_SERVER_PHOTO_BYTES) {
      const compressedFile = new File([bestBlob], "campus-photo.jpg", {
        type: "image/jpeg",
      });
      return {
        ok: true,
        file: compressedFile,
        sizeBytes: compressedFile.size,
      };
    }

    return { ok: false, code: "too_large", message: PHOTO_TOO_LARGE_MESSAGE };
  } finally {
    bitmap.close();
  }
}

export interface PhotoSelectionDeps {
  compress: (file: File) => Promise<CompressImageResult>;
  createObjectUrl: (file: File) => string;
  revokeObjectUrl: (url: string) => void;
}

export type PhotoSelectionOutcome =
  | { ok: true; file: File; previewUrl: string; statusMessage: string }
  | { ok: false; errorMessage: string };

/**
 * Validate, compress, and enforce total request payload budget for a picked photo,
 * always revoking any prior blob preview URL.
 */
export async function prepareSelectedPhoto(params: {
  file: File;
  textBytes: number;
  previousPreviewUrl: string | null;
  deps: PhotoSelectionDeps;
}): Promise<PhotoSelectionOutcome> {
  if (params.previousPreviewUrl) {
    params.deps.revokeObjectUrl(params.previousPreviewUrl);
  }

  const compressed = await params.deps.compress(params.file);
  if (!compressed.ok) {
    return { ok: false, errorMessage: compressed.message };
  }

  if (!isTotalPayloadWithinLimit(compressed.sizeBytes, params.textBytes)) {
    return { ok: false, errorMessage: PAYLOAD_TOO_LARGE_MESSAGE };
  }

  const previewUrl = params.deps.createObjectUrl(compressed.file);
  return {
    ok: true,
    file: compressed.file,
    previewUrl,
    statusMessage: `Photo ready, ${formatPhotoSizeLabel(compressed.sizeBytes)}`,
  };
}
