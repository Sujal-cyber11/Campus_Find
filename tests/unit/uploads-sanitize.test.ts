import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sanitizeUploadedImage } from "@/lib/uploads/sanitize";
import { UploadValidationError } from "@/lib/uploads/validate";

function hasJpegApp1Segment(jpegBytes: Uint8Array): boolean {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return false;
  }

  let offset = 2;
  while (offset + 3 < jpegBytes.length) {
    if (jpegBytes[offset] !== 0xff) {
      break;
    }
    const marker = jpegBytes[offset + 1];
    if (marker === undefined) {
      break;
    }
    // Start of Scan (0xDA) or End of Image (0xD9) marks end of header segments
    if (marker === 0xda || marker === 0xd9) {
      break;
    }
    if (marker === 0xe1) {
      return true;
    }
    const lenHi = jpegBytes[offset + 2];
    const lenLo = jpegBytes[offset + 3];
    if (lenHi === undefined || lenLo === undefined) {
      break;
    }
    const segLen = (lenHi << 8) | lenLo;
    if (segLen < 2) {
      break;
    }
    offset += 2 + segLen;
  }

  return false;
}

function injectJpegApp1GpsSegment(jpegBytes: Uint8Array): Uint8Array {
  const payload = Buffer.from(
    "Exif\0\0II*\0\x08\0\0\0\0\0\0\0GPS_LAT=28.6139,GPS_LON=77.2090",
    "latin1",
  );
  const segLen = payload.length + 2;
  const app1 = Buffer.alloc(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (segLen >> 8) & 0xff;
  app1[3] = segLen & 0xff;
  payload.copy(app1, 4);

  return new Uint8Array(
    Buffer.concat([
      Buffer.from(jpegBytes.subarray(0, 2)),
      app1,
      Buffer.from(jpegBytes.subarray(2)),
    ]),
  );
}

function buildOversizedPng(width: number, height: number): Uint8Array {
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (const byte of buf) {
      c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const makeChunk = (type: string, data: Buffer): Buffer => {
    const typeBuf = Buffer.from(type, "ascii");
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = makeChunk("IHDR", ihdrData);
  const iend = makeChunk("IEND", Buffer.alloc(0));
  return new Uint8Array(Buffer.concat([signature, ihdr, iend]));
}

describe("sanitizeUploadedImage (sharp EXIF & pixel guards)", () => {
  it("strips EXIF APP1 segments containing GPS markers from JPEG uploads", async () => {
    const baseJpeg = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 80, b: 160 } },
    })
      .jpeg()
      .toBuffer();

    const withGpsApp1 = injectJpegApp1GpsSegment(new Uint8Array(baseJpeg));
    expect(hasJpegApp1Segment(withGpsApp1)).toBe(true);
    expect(Buffer.from(withGpsApp1).toString("latin1")).toContain("GPS_LAT=");

    const sanitized = await sanitizeUploadedImage(withGpsApp1, "image/jpeg");

    expect(sanitized[0]).toBe(0xff);
    expect(sanitized[1]).toBe(0xd8);
    expect(hasJpegApp1Segment(sanitized)).toBe(false);
    expect(Buffer.from(sanitized).toString("latin1")).not.toContain("GPS_LAT=");
  });

  it("applies EXIF rotation so rotated phone photos come out upright with orientation stripped", async () => {
    const rotatedInput = await sharp({
      create: { width: 24, height: 12, channels: 3, background: { r: 10, g: 120, b: 70 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const inputMeta = await sharp(rotatedInput).metadata();
    expect(inputMeta.width).toBe(24);
    expect(inputMeta.height).toBe(12);
    expect(inputMeta.orientation).toBe(6);

    const sanitized = await sanitizeUploadedImage(
      new Uint8Array(rotatedInput),
      "image/jpeg",
    );
    const outMeta = await sharp(sanitized).metadata();
    expect(outMeta.width).toBe(12);
    expect(outMeta.height).toBe(24);
    expect(outMeta.orientation).toBeUndefined();
    expect(outMeta.exif).toBeUndefined();
  });

  it("re-encodes PNG and WebP in their original format without metadata", async () => {
    const pngInput = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .png()
      .toBuffer();
    const webpInput = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 4, g: 5, b: 6 } },
    })
      .webp()
      .toBuffer();

    const outPng = await sanitizeUploadedImage(new Uint8Array(pngInput), "image/png");
    const outWebp = await sanitizeUploadedImage(new Uint8Array(webpInput), "image/webp");

    expect((await sharp(outPng).metadata()).format).toBe("png");
    expect((await sharp(outWebp).metadata()).format).toBe("webp");
  });

  it("rejects corrupt image bytes with a generic UploadValidationError", async () => {
    const corrupt = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xde, 0xad, 0xbe, 0xef]);

    await expect(sanitizeUploadedImage(corrupt, "image/jpeg")).rejects.toThrow(
      UploadValidationError,
    );
  });

  it("rejects oversized pixel dimensions exceeding 40,000,000 pixels", async () => {
    const hugePng = buildOversizedPng(10_000, 5_000);

    await expect(sanitizeUploadedImage(hugePng, "image/png")).rejects.toThrow(
      UploadValidationError,
    );
  });
});
