import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  connectionMock,
  getCurrentUserMock,
  requireActiveUserMock,
  createSupabaseServerClientMock,
  createSupabaseAdminClientMock,
  createPrivatePhotoSignedUrlMock,
} = vi.hoisted(() => ({
  connectionMock: vi.fn(async () => undefined),
  getCurrentUserMock: vi.fn(),
  requireActiveUserMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  createSupabaseAdminClientMock: vi.fn(() => {
    throw new Error("Admin client (service role) MUST NOT be called in dashboard/report queries");
  }),
  createPrivatePhotoSignedUrlMock: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: getCurrentUserMock,
  requireActiveUser: requireActiveUserMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: createSupabaseAdminClientMock,
}));

vi.mock("@/lib/uploads/storage", () => ({
  createPrivatePhotoSignedUrl: createPrivatePhotoSignedUrlMock,
}));

import { getUserDashboardClaims } from "@/lib/claims/queries";
import {
  getOwnerPrivateDetails,
  getOwnerReportMatches,
  getPublicReport,
  getRecentReports,
  getUserDashboardReports,
  listPublicReports,
} from "@/lib/reports/queries";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const REPORT_ID = "33333333-3333-4333-8333-333333333333";

describe("dashboard and report queries use only the user-scoped RLS client", () => {
  beforeEach(() => {
    getCurrentUserMock.mockReset();
    requireActiveUserMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    createSupabaseAdminClientMock.mockClear();
    createPrivatePhotoSignedUrlMock.mockReset();
  });

  it("reads user dashboard reports and claims strictly via user server client (zero service role)", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: USER_ID,
      email: "student@example.com",
      displayName: "Student",
      role: "user",
      accountStatus: "active",
    });

    const fromTables: string[] = [];
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        fromTables.push(table);
        if (table === "reports") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: REPORT_ID,
                        title: "Black bottle",
                        type: "lost",
                        status: "active",
                        created_at: "2026-12-01T00:00:00Z",
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "claims") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "44444444-4444-4444-8444-444444444444",
                        report_id: REPORT_ID,
                        status: "pending",
                        created_at: "2026-12-02T00:00:00Z",
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: REPORT_ID, title: "Casio calculator" }],
              error: null,
            }),
          }),
        };
      },
    });

    const reportsRes = await getUserDashboardReports();
    const claimsRes = await getUserDashboardClaims();

    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
    expect(reportsRes.error).toBeNull();
    expect(reportsRes.items).toHaveLength(1);
    expect(claimsRes.error).toBeNull();
    expect(claimsRes.items[0]?.reportTitle).toBe("Casio calculator");
    expect(fromTables).toEqual(["reports", "claims", "public_reports_v"]);
  });

  it("queries only public_reports_v for browse, detail, and recent reports", async () => {
    const queriedTables: string[] = [];
    createSupabaseServerClientMock.mockResolvedValue({
      storage: {
        from: () => ({
          getPublicUrl: (p: string) => ({
            data: { publicUrl: `https://cdn.example/${p}` },
          }),
        }),
      },
      from: (table: string) => {
        queriedTables.push(table);
        const chain = {
          eq: () => chain,
          gte: () => chain,
          textSearch: () => chain,
          order: () => chain,
          limit: async () => ({ data: [], error: null }),
          range: async () => ({ data: [], error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return {
          select: () => chain,
        };
      },
    });

    expect((await getPublicReport("invalid-uuid")).status).toBe("invalid");
    expect(queriedTables).toHaveLength(0);

    await listPublicReports({ type: "found", page: 1 });
    await getRecentReports("lost", 6);
    await getPublicReport(REPORT_ID);

    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
    expect(queriedTables.every((t) => t === "public_reports_v")).toBe(true);
  });

  it("blocks anonymous and non-owner callers from owner private details and matches without touching service role", async () => {
    getCurrentUserMock.mockResolvedValueOnce(null);
    expect(await getOwnerPrivateDetails(REPORT_ID)).toBeNull();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();

    getCurrentUserMock.mockResolvedValue({
      id: USER_ID,
      email: "student@example.com",
      displayName: "Student",
      role: "user",
      accountStatus: "active",
    });

    const queriedTables: string[] = [];
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        queriedTables.push(table);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: REPORT_ID,
                  user_id: OTHER_USER_ID,
                  has_private_photo: true,
                },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    expect(await getOwnerPrivateDetails(REPORT_ID)).toBeNull();
    expect(await getOwnerReportMatches(REPORT_ID, "found")).toBeNull();
    expect(queriedTables).toEqual(["reports", "reports"]);
    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
  });
});
