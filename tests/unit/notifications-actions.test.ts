import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  requireActiveUserMock,
  createSupabaseServerClientMock,
  consumeRateLimitMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireActiveUserMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireActiveUser: requireActiveUserMock,
}));

vi.mock("@/lib/rate-limit/limiter", () => ({
  consumeRateLimit: consumeRateLimitMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notifications/actions";

const ACTIVE_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@example.com",
  displayName: "Aarav",
  role: "user" as const,
  accountStatus: "active" as const,
};

const NOTIF_ID = "22222222-2222-4222-8222-222222222222";

describe("notifications actions", () => {
  beforeEach(() => {
    requireActiveUserMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    consumeRateLimitMock.mockReset();
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 10, resetAt: "" });
    revalidatePathMock.mockReset();
  });

  it("rejects unauthenticated users on markNotificationReadAction and markAllNotificationsReadAction", async () => {
    requireActiveUserMock.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    const fd = new FormData();
    fd.set("notificationId", NOTIF_ID);

    await expect(markNotificationReadAction(fd)).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    await expect(markAllNotificationsReadAction()).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("skips DB calls on invalid notificationId and handles client errors gracefully", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);

    const invalidFd = new FormData();
    invalidFd.set("notificationId", "not-a-uuid");
    await markNotificationReadAction(invalidFd);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();

    createSupabaseServerClientMock.mockRejectedValue(new Error("Client init error"));
    const validFd = new FormData();
    validFd.set("notificationId", NOTIF_ID);

    await expect(markNotificationReadAction(validFd)).resolves.toBeUndefined();
    await expect(markAllNotificationsReadAction()).resolves.toBeUndefined();
    expect(revalidatePathMock).toHaveBeenCalledWith("/notifications");
    expect(revalidatePathMock).toHaveBeenCalledWith("/", "layout");
  });

  it("updates only is_read=true scoped to user_id and revalidates on success", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);

    const eqCalls: Array<[string, unknown]> = [];
    const updatePayloads: Array<Record<string, unknown>> = [];

    const chain = {
      eq: (col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return chain;
      },
    };

    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        expect(table).toBe("notifications");
        return {
          update: (payload: Record<string, unknown>) => {
            updatePayloads.push(payload);
            return chain;
          },
        };
      },
    });

    const fd = new FormData();
    fd.set("notificationId", NOTIF_ID);
    await markNotificationReadAction(fd);

    expect(updatePayloads[0]).toEqual({ is_read: true });
    expect(eqCalls).toEqual([
      ["id", NOTIF_ID],
      ["user_id", ACTIVE_USER.id],
      ["is_read", false],
    ]);

    eqCalls.length = 0;
    updatePayloads.length = 0;

    await markAllNotificationsReadAction();
    expect(updatePayloads[0]).toEqual({ is_read: true });
    expect(eqCalls).toEqual([
      ["user_id", ACTIVE_USER.id],
      ["is_read", false],
    ]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/notifications");
    expect(revalidatePathMock).toHaveBeenCalledWith("/", "layout");
    expect(consumeRateLimitMock).toHaveBeenCalledWith(
      `notifications:read:user:${ACTIVE_USER.id}`,
      120,
      300,
    );
    expect(consumeRateLimitMock).toHaveBeenCalledWith(
      `notifications:read_all:user:${ACTIVE_USER.id}`,
      20,
      300,
    );
  });

  it("blocks throttled requests and fails closed when rate limiter errors", async () => {
    requireActiveUserMock.mockResolvedValue(ACTIVE_USER);
    consumeRateLimitMock.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: "",
    });

    const fd = new FormData();
    fd.set("notificationId", NOTIF_ID);

    await expect(markNotificationReadAction(fd)).resolves.toBeUndefined();
    await expect(markAllNotificationsReadAction()).resolves.toBeUndefined();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();

    consumeRateLimitMock.mockRejectedValue(new Error("RPC unavailable"));

    await expect(markNotificationReadAction(fd)).resolves.toBeUndefined();
    await expect(markAllNotificationsReadAction()).resolves.toBeUndefined();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});
