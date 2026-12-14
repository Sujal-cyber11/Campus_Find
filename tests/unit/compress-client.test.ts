import { describe, expect, it } from "vitest";
import {
  compressImageFile,
  computeTargetSize,
  estimateReportPayloadBytes,
  formatPhotoSizeLabel,
  isTotalPayloadWithinLimit,
  MAX_LONG_EDGE_PX,
  nextQualityStep,
  shrinkLongEdge,
  UNSUPPORTED_PHOTO_MESSAGE,
} from "@/lib/uploads/compress-client";

describe("computeTargetSize", () => {
  it("never upscales images smaller than or equal to maxLongEdge", () => {
    expect(computeTargetSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(computeTargetSize(1600, 1200)).toEqual({ width: 1600, height: 1200 });
    expect(computeTargetSize(10, 5)).toEqual({ width: 10, height: 5 });
  });

  it("caps longest edge at 1600px while preserving landscape and portrait aspect ratios", () => {
    expect(computeTargetSize(3200, 1600)).toEqual({
      width: MAX_LONG_EDGE_PX,
      height: 800,
    });
    expect(computeTargetSize(2000, 4000)).toEqual({
      width: 800,
      height: MAX_LONG_EDGE_PX,
    });
    expect(computeTargetSize(4032, 3024)).toEqual({
      width: MAX_LONG_EDGE_PX,
      height: 1200,
    });
    expect(computeTargetSize(12000, 8000)).toEqual({
      width: MAX_LONG_EDGE_PX,
      height: 1067,
    });
  });

  it("handles invalid dimensions defensively", () => {
    expect(computeTargetSize(0, 500)).toEqual({ width: 1, height: 1 });
    expect(computeTargetSize(-100, 200)).toEqual({ width: 1, height: 1 });
    expect(computeTargetSize(Number.NaN, 100)).toEqual({ width: 1, height: 1 });
  });
});

describe("nextQualityStep and shrinkLongEdge", () => {
  it("steps down 0.82 -> 0.72 -> 0.62 -> 0.52 and stops with null", () => {
    expect(nextQualityStep(0.82)).toBe(0.72);
    expect(nextQualityStep(0.72)).toBe(0.62);
    expect(nextQualityStep(0.62)).toBe(0.52);
    expect(nextQualityStep(0.52)).toBeNull();
    expect(nextQualityStep(0.4)).toBeNull();
  });

  it("shrinks longest edge by 15% down to minimum 1px", () => {
    expect(shrinkLongEdge(1600)).toBe(1360);
    expect(shrinkLongEdge(1360)).toBe(1156);
    expect(shrinkLongEdge(1)).toBe(1);
  });
});

describe("payload and size helpers", () => {
  it("formats megabyte size labels and guards total payload under Vercel limit", () => {
    expect(formatPhotoSizeLabel(838_861)).toBe("0.8 MB");
    expect(formatPhotoSizeLabel(10_000)).toBe("0.1 MB");
    expect(estimateReportPayloadBytes(1_000_000, 2_000)).toBe(1_002_000 + 16 * 1024);
    expect(isTotalPayloadWithinLimit(1_500_000, 4_000)).toBe(true);
    expect(isTotalPayloadWithinLimit(4 * 1024 * 1024, 100_000)).toBe(false);
  });

  it("keeps small valid JPEG/PNG/WebP fallback without original filename if decode is unavailable, and rejects HEIC/oversized", async () => {
    const smallJpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], "my-secret-phone-name.jpg", {
      type: "image/jpeg",
    });
    const okRes = await compressImageFile(smallJpeg);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.file.name).toBe("campus-photo.jpg");
      expect(okRes.file.type).toBe("image/jpeg");
    }

    const heic = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], "IMG_9999.HEIC", {
      type: "image/heic",
    });
    const badRes = await compressImageFile(heic);
    expect(badRes).toEqual({
      ok: false,
      code: "unsupported",
      message: UNSUPPORTED_PHOTO_MESSAGE,
    });

    const largeUndecodable = new File([new Uint8Array(900 * 1024)], "big.jpg", {
      type: "image/jpeg",
    });
    const bigBadRes = await compressImageFile(largeUndecodable);
    expect(bigBadRes.ok).toBe(false);
  });
});
