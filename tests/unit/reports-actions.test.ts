import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  headersMock,
  redirectMock,
  requireActiveUserMock,
  consumeRateLimitMock,
  createSupabaseServerClientMock,
  uploadReportPhotoMock,
  deleteUploadedMock,
  runMatchingForReportMock,
  sanitizeUploadedImageMock,
} = vi.hoisted(() => ({
  headersMock: vi.fn(async () => new Headers({ "x-forwarded-for": "203.0.113.10" })),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  requireActiveUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  uploadReportPhotoMock: vi.fn(),
  deleteUploadedMock: vi.fn(),
  runMatchingForReportMock: vi.fn(),
  sanitizeUploadedImageMock: vi.fn(async (buffer: Uint8Array) => buffer),
}));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/auth/session", () => ({
  requireActiveUser: requireActiveUserMock,
}));

vi.mock("@/lib/rate-limit/limiter", () => ({
  consumeRateLimit: consumeRateLimitMock,
  extractClientIp: (hdrs: Headers) =>
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

vi.mock("@/lib/uploads/storage", () => ({
  buildReportPhotoPath: (userId: string, reportId: string, ext: string) =>
    `${userId}/${reportId}/mock-uuid.${ext}`,
  getBucketForCategory: (cat: string) =>
    cat === "id_card" || cat === "wallet_cards"
      ? "report-photos-private"
      : "report-photos-public",
  uploadReportPhoto: uploadReportPhotoMock,
  deleteUploaded: deleteUploadedMock,
}));

vi.mock("@/lib/uploads/sanitize", () => ({
  sanitizeUploadedImage: sanitizeUploadedImageMock,
}));

vi.mock("@/lib/matching/engine", () => ({
  MATCHING_TOTAL_BUDGET_MS: 7000,
  runMatchingForReport: runMatchingForReportMock,
}));

import { createReportAction } from "@/lib/reports/actions";
import { UploadValidationError } from "@/lib/uploads/validate";

const ACTIVE_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@example.com",
  displayName: "Aarav",
  role: "user" as const,
  accountStatus: "active" as const,
};

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function buildFoundFormData(overrides?: Partial<Record<string, string | File>>): FormData {
  const fd = new FormData();
  const todayIso = new Date().toISOString().slice(0, 10);
  fd.set("type", "found");
  fd.set("category", "electronics");
  fd.set("title", "Casio scientific calculator");
  fd.set("description", "Found a black Casio fx-991ES calculator near Block 2.");
  fd.set("location_code", "block_2_cse");
  fd.set("incident_date", todayIso);
  fd.set("handover_method", "direct");
  fd.set(
    "photo",
    new File([JPEG_HEADER], "calculator.jpg", { type: "image/jpeg" }),
  );
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) {
        fd.set(k, v);
      }
    }
  }
  return fd;
}

describe("createReportAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    requireActiveUserMock.mockReset();
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    uploadReportPhotoMock.mockReset();
    deleteUploadedMock.mockReset();
    runMatchingForReportMock.mockReset();
    sanitizeUploadedImageMock.mockReset();
    sanitizeUploadedImageMock.mockImplementation(async (buffer: Uint8Array) => buffer);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("redirects unauthenticated callers before rate-limiting or parsing", async () => {
    requireActiveUserMock.mockRejectedValueOnce(new Error("NEXT_REDIRECT:/login"));

    await expect(createReportAction({}, new FormData())).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(consumeRateLimitMock).not.toHaveBeenCalled();
  });

  it("fails closed when rate limiter throws or rejects exceeded limits", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockRejectedValueOnce(new Error("RPC unavailable"));

    const unavailableRes = await createReportAction({}, buildFoundFormData());
    expect(unavailableRes.error).toContain("temporarily unavailable");

    consumeRateLimitMock
      .mockResolvedValueOnce({ allowed: true, remaining: 4, resetAt: "" })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: "" });

    const throttledRes = await createReportAction({}, buildFoundFormData());
    expect(throttledRes.error).toContain("hourly report submission limit");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("returns Zod field errors on invalid input without uploading or inserting", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "" });

    const invalidFd = new FormData();
    invalidFd.set("type", "lost");
    invalidFd.set("category", "electronics");
    invalidFd.set("title", "ab");
    invalidFd.set("description", "too short");
    invalidFd.set("location_code", "other");
    invalidFd.set("incident_date", "2026-01-01");

    const res = await createReportAction({}, invalidFd);
    expect(res.error).toContain("fix the highlighted fields");
    expect(res.fieldErrors?.title).toBeTruthy();
    expect(res.fieldErrors?.description).toBeTruthy();
    expect(res.fieldErrors?.location_detail).toBeTruthy();
    expect(uploadReportPhotoMock).not.toHaveBeenCalled();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("rejects upload and skips storage when sharp sanitization fails", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "" });
    sanitizeUploadedImageMock.mockRejectedValueOnce(
      new UploadValidationError(
        "Could not process this image. Please upload another valid JPEG, PNG, or WebP file.",
      ),
    );

    const res = await createReportAction({}, buildFoundFormData());
    expect(res.error).toContain("fix the highlighted fields");
    expect(res.fieldErrors?.photo?.[0]).toContain("Could not process this image");
    expect(uploadReportPhotoMock).not.toHaveBeenCalled();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("returns field error cleanly when storage upload fails", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "" });
    uploadReportPhotoMock.mockResolvedValueOnce({
      ok: false,
      error: "Could not upload photo. Please try again.",
    });

    const res = await createReportAction({}, buildFoundFormData());
    expect(res.error).toBe("Could not upload photo. Please try again.");
    expect(res.fieldErrors?.photo).toContain(
      "Could not upload photo. Please try again.",
    );
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("cleans up uploaded object on reports insert failure and cleans up both object and report on private details failure", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "" });
    uploadReportPhotoMock.mockResolvedValue({
      ok: true,
      path: `${ACTIVE_USER.id}/rep-1/mock-uuid.jpg`,
    });
    deleteUploadedMock.mockResolvedValue(true);

    // 1) reports insert error -> deleteUploaded called
    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: () => ({
        insert: async () => ({ error: { code: "23514", message: "check failed" } }),
      }),
    });

    const reportFailRes = await createReportAction({}, buildFoundFormData());
    expect(reportFailRes.error).toContain("Could not submit your report");
    expect(deleteUploadedMock).toHaveBeenCalledWith(
      `${ACTIVE_USER.id}/rep-1/mock-uuid.jpg`,
      "report-photos-public",
    );

    // 2) report_private_details insert error -> deleteUploaded AND reports.delete called
    deleteUploadedMock.mockClear();
    const eqUserMock = vi.fn().mockResolvedValue({ error: null });
    const eqIdMock = vi.fn(() => ({ eq: eqUserMock }));
    const deleteMock = vi.fn(() => ({ eq: eqIdMock }));

    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "reports") {
          return {
            insert: async () => ({ error: null }),
            delete: deleteMock,
          };
        }
        return {
          insert: async () => ({ error: { code: "42501", message: "rls denied" } }),
        };
      },
    });

    const fdWithPrivate = buildFoundFormData({
      private_notes: "Initials scratched inside battery cover",
    });
    const privateFailRes = await createReportAction({}, fdWithPrivate);
    expect(privateFailRes.error).toContain("Could not save private report details");
    expect(deleteUploadedMock).toHaveBeenCalledTimes(1);
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it("inserts report with session user_id, runs matching, swallows matching errors, and redirects to created report", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "" });
    uploadReportPhotoMock.mockResolvedValueOnce({
      ok: true,
      path: `${ACTIVE_USER.id}/generated-id/mock-uuid.jpg`,
    });
    runMatchingForReportMock.mockRejectedValueOnce(new Error("Matching failed"));

    const reportInserts: Array<Record<string, unknown>> = [];
    const privateInserts: Array<Record<string, unknown>> = [];

    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: (table: string) => ({
        insert: async (payload: Record<string, unknown>) => {
          if (table === "reports") {
            reportInserts.push(payload);
          } else {
            privateInserts.push(payload);
          }
          return { error: null };
        },
      }),
    });

    const fd = buildFoundFormData({
      handover_note: "Collected at Block 2 ground security desk",
      user_id: "99999999-9999-4999-8999-999999999999",
    });

    await expect(createReportAction({}, fd)).rejects.toThrow(
      /^NEXT_REDIRECT:\/reports\/[0-9a-f-]{36}\?created=1$/i,
    );

    expect(reportInserts).toHaveLength(1);
    expect(reportInserts[0]?.user_id).toBe(ACTIVE_USER.id);
    expect(privateInserts).toHaveLength(1);
    expect(privateInserts[0]?.handover_note).toBe(
      "Collected at Block 2 ground security desk",
    );
    expect(runMatchingForReportMock).toHaveBeenCalledTimes(1);
  });
});
