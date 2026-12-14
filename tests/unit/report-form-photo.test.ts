import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/reports/actions", () => ({
  createReportAction: vi.fn(),
}));

const { compressImageFileMock } = vi.hoisted(() => ({
  compressImageFileMock: vi.fn(),
}));

vi.mock("@/lib/uploads/compress-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/uploads/compress-client")>(
    "@/lib/uploads/compress-client",
  );
  return {
    ...actual,
    compressImageFile: compressImageFileMock,
  };
});

import { FoundReportForm } from "@/components/reports/found-report-form";
import {
  PAYLOAD_TOO_LARGE_MESSAGE,
  prepareSelectedPhoto,
  UNSUPPORTED_PHOTO_MESSAGE,
} from "@/lib/uploads/compress-client";

describe("report form camera/gallery capture UI and photo preparation", () => {
  it("renders Take a photo (capture=environment) and Choose from gallery (no capture) with polite status region", () => {
    const html = renderToStaticMarkup(
      createElement(FoundReportForm, {
        todayIso: "2026-12-14",
        minDateIso: "2026-09-15",
      }),
    );

    expect(html).toContain("Take a photo");
    expect(html).toContain("Choose from gallery");

    const cameraInput = html.match(/<input[^>]*id="report-photo-camera"[^>]*>/)?.[0] ?? "";
    expect(cameraInput).toContain('type="file"');
    expect(cameraInput).toContain('accept="image/jpeg,image/png,image/webp,image/*"');
    expect(cameraInput).toContain('capture="environment"');

    const galleryInput = html.match(/<input[^>]*id="report-photo-gallery"[^>]*>/)?.[0] ?? "";
    expect(galleryInput).toContain('type="file"');
    expect(galleryInput).toContain('accept="image/jpeg,image/png,image/webp,image/*"');
    expect(galleryInput).not.toContain("capture=");

    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain("getUserMedia");
  });

  it("compresses selected photo, announces ready size, shows unsupported-format error, and revokes old previews", async () => {
    const revokeMock = vi.fn();
    const createMock = vi.fn(() => "blob:https://example.local/preview-1");
    const compressedFile = new File([new Uint8Array(838_861)], "campus-photo.jpg", {
      type: "image/jpeg",
    });

    compressImageFileMock.mockResolvedValueOnce({
      ok: true,
      file: compressedFile,
      sizeBytes: compressedFile.size,
    });

    const okOutcome = await prepareSelectedPhoto({
      file: new File([new Uint8Array(5_000_000)], "IMG_001.JPG", { type: "image/jpeg" }),
      textBytes: 1024,
      previousPreviewUrl: "blob:https://example.local/old-preview",
      deps: {
        compress: compressImageFileMock,
        createObjectUrl: createMock,
        revokeObjectUrl: revokeMock,
      },
    });

    expect(revokeMock).toHaveBeenCalledWith("blob:https://example.local/old-preview");
    expect(createMock).toHaveBeenCalledWith(compressedFile);
    expect(okOutcome).toEqual({
      ok: true,
      file: compressedFile,
      previewUrl: "blob:https://example.local/preview-1",
      statusMessage: "Photo ready, 0.8 MB",
    });

    compressImageFileMock.mockResolvedValueOnce({
      ok: false,
      code: "unsupported",
      message: UNSUPPORTED_PHOTO_MESSAGE,
    });

    const unsupportedOutcome = await prepareSelectedPhoto({
      file: new File([new Uint8Array(100)], "photo.heic", { type: "image/heic" }),
      textBytes: 1024,
      previousPreviewUrl: "blob:https://example.local/preview-1",
      deps: {
        compress: compressImageFileMock,
        createObjectUrl: createMock,
        revokeObjectUrl: revokeMock,
      },
    });

    expect(revokeMock).toHaveBeenCalledWith("blob:https://example.local/preview-1");
    expect(unsupportedOutcome).toEqual({
      ok: false,
      errorMessage: "This photo format isn't supported. Try a JPEG or PNG photo.",
    });

    compressImageFileMock.mockResolvedValueOnce({
      ok: true,
      file: compressedFile,
      sizeBytes: 4_250_000,
    });

    const tooBigPayloadOutcome = await prepareSelectedPhoto({
      file: compressedFile,
      textBytes: 5_000,
      previousPreviewUrl: null,
      deps: {
        compress: compressImageFileMock,
        createObjectUrl: createMock,
        revokeObjectUrl: revokeMock,
      },
    });

    expect(tooBigPayloadOutcome).toEqual({
      ok: false,
      errorMessage: PAYLOAD_TOO_LARGE_MESSAGE,
    });
  });
});
