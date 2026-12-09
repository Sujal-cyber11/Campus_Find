import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { getCurrentUserMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: getCurrentUserMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

import {
  createPrivatePhotoSignedUrl,
  deleteUploaded,
  getBucketForCategory,
  PRIVATE_PHOTO_BUCKET,
  PUBLIC_PHOTO_BUCKET,
  uploadReportPhoto,
} from "@/lib/uploads/storage";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const REPORT_ID = "33333333-3333-4333-8333-333333333333";

describe("uploads storage routing, upload, delete, and signed URLs", () => {
  beforeEach(() => {
    getCurrentUserMock.mockReset();
    createSupabaseServerClientMock.mockReset();
  });

  it("routes id_card and wallet_cards to private bucket and all others to public bucket", () => {
    expect(getBucketForCategory("id_card")).toBe(PRIVATE_PHOTO_BUCKET);
    expect(getBucketForCategory("wallet_cards")).toBe(PRIVATE_PHOTO_BUCKET);

    for (const cat of [
      "electronics",
      "keys",
      "books_notes",
      "accessories",
      "clothing",
      "other",
    ] as const) {
      expect(getBucketForCategory(cat)).toBe(PUBLIC_PHOTO_BUCKET);
    }
  });

  it("uploads with upsert=false and handles storage upload or remove failures cleanly", async () => {
    const uploadMock = vi.fn().mockResolvedValue({
      data: { path: `${OWNER_ID}/${REPORT_ID}/file.jpg` },
      error: null,
    });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const storageFromMock = vi.fn(() => ({
      upload: uploadMock,
      remove: removeMock,
    }));
    createSupabaseServerClientMock.mockResolvedValue({
      storage: { from: storageFromMock },
    });

    const okUpload = await uploadReportPhoto({
      bucket: PRIVATE_PHOTO_BUCKET,
      path: `${OWNER_ID}/${REPORT_ID}/file.jpg`,
      buffer: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    });
    expect(okUpload).toEqual({
      ok: true,
      path: `${OWNER_ID}/${REPORT_ID}/file.jpg`,
    });
    expect(storageFromMock).toHaveBeenCalledWith(PRIVATE_PHOTO_BUCKET);
    expect(uploadMock).toHaveBeenCalledWith(
      `${OWNER_ID}/${REPORT_ID}/file.jpg`,
      expect.any(Uint8Array),
      { contentType: "image/jpeg", upsert: false },
    );

    expect(await deleteUploaded("", PRIVATE_PHOTO_BUCKET)).toBe(false);
    expect(
      await deleteUploaded(`${OWNER_ID}/${REPORT_ID}/file.jpg`, PRIVATE_PHOTO_BUCKET),
    ).toBe(true);

    uploadMock.mockResolvedValueOnce({ data: null, error: { message: "bucket full" } });
    const failedUpload = await uploadReportPhoto({
      bucket: PUBLIC_PHOTO_BUCKET,
      path: `${OWNER_ID}/${REPORT_ID}/file.jpg`,
      buffer: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    });
    expect(failedUpload.ok).toBe(false);
  });

  it("denies private signed URLs to invalid IDs, anon, and non-owners; grants 60s signed URL to owner", async () => {
    expect(await createPrivatePhotoSignedUrl("not-a-uuid")).toBeNull();

    getCurrentUserMock.mockResolvedValueOnce(null);
    expect(await createPrivatePhotoSignedUrl(REPORT_ID)).toBeNull();

    // Non-owner rejected without calling createSignedUrl
    getCurrentUserMock.mockResolvedValue({
      id: OTHER_ID,
      email: "other@example.com",
      displayName: "Other",
      role: "user",
      accountStatus: "active",
    });
    const createSignedUrlMock = vi.fn();
    createSupabaseServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: REPORT_ID, user_id: OWNER_ID, has_private_photo: true },
              error: null,
            }),
          }),
        }),
      }),
      storage: { from: () => ({ createSignedUrl: createSignedUrlMock }) },
    });
    expect(await createPrivatePhotoSignedUrl(REPORT_ID)).toBeNull();
    expect(createSignedUrlMock).not.toHaveBeenCalled();

    // Owner granted 60s signed URL
    getCurrentUserMock.mockResolvedValue({
      id: OWNER_ID,
      email: "owner@example.com",
      displayName: "Owner",
      role: "user",
      accountStatus: "active",
    });
    createSignedUrlMock.mockResolvedValueOnce({
      data: { signedUrl: "https://cdn.example/signed?token=abc" },
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () =>
              table === "reports"
                ? {
                    data: { id: REPORT_ID, user_id: OWNER_ID, has_private_photo: true },
                    error: null,
                  }
                : {
                    data: { private_photo_path: `${OWNER_ID}/${REPORT_ID}/secret.jpg` },
                    error: null,
                  },
          }),
        }),
      }),
      storage: {
        from: (bucket: string) => {
          expect(bucket).toBe(PRIVATE_PHOTO_BUCKET);
          return { createSignedUrl: createSignedUrlMock };
        },
      },
    });

    expect(await createPrivatePhotoSignedUrl(REPORT_ID)).toBe(
      "https://cdn.example/signed?token=abc",
    );
    expect(createSignedUrlMock).toHaveBeenCalledWith(
      `${OWNER_ID}/${REPORT_ID}/secret.jpg`,
      60,
    );
  });
});
