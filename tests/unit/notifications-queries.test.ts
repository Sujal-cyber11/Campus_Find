import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  connectionMock,
  getCurrentUserMock,
  requireActiveUserMock,
  createSupabaseServerClientMock,
  createSupabaseAdminClientMock,
} = vi.hoisted(() => ({
  connectionMock: vi.fn(async () => undefined),
  getCurrentUserMock: vi.fn(),
  requireActiveUserMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  createSupabaseAdminClientMock: vi.fn(() => {
    throw new Error("Admin client must NOT be called in notifications queries");
  }),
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

import {
  getUnreadNotificationCount,
  getUserNotifications,
} from "@/lib/notifications/queries";

const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("notifications queries", () => {
  beforeEach(() => {
    getCurrentUserMock.mockReset();
    requireActiveUserMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    createSupabaseAdminClientMock.mockClear();
  });

  it("loads user notifications via user-scoped client only and sanitizes external link_path", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: USER_ID,
      email: "student@example.com",
      displayName: "Aarav",
      role: "user",
      accountStatus: "active",
    });

    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        expect(table).toBe("notifications");
        return {
          select: () => ({
            eq: (col: string, val: unknown) => {
              expect(col).toBe("user_id");
              expect(val).toBe(USER_ID);
              return {
                order: () => ({
                  order: () => ({
                    limit: async () => ({
                      data: [
                        {
                          id: "n1",
                          kind: "match_found",
                          title: "Possible match",
                          body: "Bottle",
                          link_path: "/reports/33333333-3333-4333-8333-333333333333",
                          is_read: false,
                          created_at: "2026-12-09T10:00:00Z",
                        },
                        {
                          id: "n2",
                          kind: "claim_accepted",
                          title: "Accepted",
                          body: "Keys",
                          link_path: "https://evil.example.com",
                          is_read: true,
                          created_at: "2026-12-08T10:00:00Z",
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              };
            },
          }),
        };
      },
    });

    const result = await getUserNotifications();
    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
    expect(result.error).toBeNull();
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.linkPath).toBe(
      "/reports/33333333-3333-4333-8333-333333333333",
    );
    expect(result.items[1]?.linkPath).toBe("/dashboard");
  });

  it("returns friendly error when notifications query fails", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: USER_ID,
      email: "student@example.com",
      displayName: "Aarav",
      role: "user",
      accountStatus: "active",
    });
    createSupabaseServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              order: () => ({
                limit: async () => ({ data: null, error: { message: "boom" } }),
              }),
            }),
          }),
        }),
      }),
    });

    const res = await getUserNotifications();
    expect(res.items).toEqual([]);
    expect(res.error).toContain("Unable to load notifications");
  });

  it("returns 0 unread count for anonymous visitors and counts unread via user-scoped client", async () => {
    getCurrentUserMock.mockResolvedValueOnce(null);
    expect(await getUnreadNotificationCount()).toBe(0);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();

    getCurrentUserMock.mockResolvedValue({
      id: USER_ID,
      email: "student@example.com",
      displayName: "Aarav",
      role: "user",
      accountStatus: "active",
    });

    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        expect(table).toBe("notifications");
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ count: 3, error: null }),
            }),
          }),
        };
      },
    });

    expect(await getUnreadNotificationCount()).toBe(3);
    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
  });
});
