import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  redirectMock,
  connectionMock,
  createSupabaseServerClientMock,
  consumeRateLimitMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  connectionMock: vi.fn(async () => undefined),
  createSupabaseServerClientMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

vi.mock("@/lib/rate-limit/limiter", () => ({
  consumeRateLimit: consumeRateLimitMock,
}));

import {
  dismissFlagAction,
  removeFlaggedReportAction,
  runExpiryAction,
  setAccountStatusAction,
} from "@/lib/admin/actions";
import { getAdminOverview } from "@/lib/admin/queries";
import {
  dismissFlagSchema,
  removeFlaggedReportSchema,
  setAccountStatusSchema,
} from "@/lib/admin/validation";
import { requireAdmin } from "@/lib/auth/session";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FLAG_ID = "11111111-1111-4111-8111-111111111111";
const REPORT_ID = "22222222-2222-4222-8222-222222222222";

function mockSessionProfile(opts: {
  userId: string | null;
  role?: "user" | "admin";
  accountStatus?: "active" | "suspended";
}) {
  createSupabaseServerClientMock.mockResolvedValue({
    auth: {
      getUser: async () => ({
        data: { user: opts.userId ? { id: opts.userId, email: "u@example.com" } : null },
        error: null,
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: opts.userId
              ? {
                  id: opts.userId,
                  display_name: "Test User",
                  role: opts.role ?? "user",
                  account_status: opts.accountStatus ?? "active",
                }
              : null,
            error: null,
          }),
        }),
      }),
    }),
  });
}

describe("requireAdmin access guard", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    createSupabaseServerClientMock.mockReset();
  });

  it("redirects logged-out visitors to /login, suspended users to /login?error=suspended, and non-admins to /dashboard", async () => {
    mockSessionProfile({ userId: null });
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/login");

    mockSessionProfile({ userId: ADMIN_ID, role: "admin", accountStatus: "suspended" });
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/login?error=suspended");

    mockSessionProfile({ userId: OTHER_USER_ID, role: "user", accountStatus: "active" });
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/dashboard");
  });

  it("allows an active admin user", async () => {
    mockSessionProfile({ userId: ADMIN_ID, role: "admin", accountStatus: "active" });
    const admin = await requireAdmin();
    expect(admin.id).toBe(ADMIN_ID);
    expect(admin.role).toBe("admin");
  });
});

describe("admin validation schemas", () => {
  it("validates flag dismissal, report removal, and account status schemas", () => {
    expect(dismissFlagSchema.safeParse({ flag_id: FLAG_ID }).success).toBe(true);
    expect(dismissFlagSchema.safeParse({ flag_id: "bad" }).success).toBe(false);

    expect(
      removeFlaggedReportSchema.safeParse({ flag_id: FLAG_ID, report_id: REPORT_ID })
        .success,
    ).toBe(true);

    expect(
      setAccountStatusSchema.safeParse({
        user_id: OTHER_USER_ID,
        account_status: "suspended",
      }).success,
    ).toBe(true);
    expect(
      setAccountStatusSchema.safeParse({
        user_id: OTHER_USER_ID,
        account_status: "admin",
      }).success,
    ).toBe(false);
  });
});

describe("admin actions enforcement and fail-closed limits", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    createSupabaseServerClientMock.mockReset();
    consumeRateLimitMock.mockReset();
  });

  it("blocks non-admin callers on every admin action and blocks self-suspension", async () => {
    mockSessionProfile({ userId: OTHER_USER_ID, role: "user", accountStatus: "active" });

    const flagFd = new FormData();
    flagFd.set("flag_id", FLAG_ID);
    flagFd.set("report_id", REPORT_ID);
    const statusFd = new FormData();
    statusFd.set("user_id", OTHER_USER_ID);
    statusFd.set("account_status", "suspended");

    await expect(dismissFlagAction({}, flagFd)).rejects.toThrow("NEXT_REDIRECT:/dashboard");
    await expect(removeFlaggedReportAction({}, flagFd)).rejects.toThrow("NEXT_REDIRECT:/dashboard");
    await expect(setAccountStatusAction({}, statusFd)).rejects.toThrow("NEXT_REDIRECT:/dashboard");
    await expect(runExpiryAction({})).rejects.toThrow("NEXT_REDIRECT:/dashboard");

    mockSessionProfile({ userId: null });
    await expect(dismissFlagAction({}, flagFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(removeFlaggedReportAction({}, flagFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(setAccountStatusAction({}, statusFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(runExpiryAction({})).rejects.toThrow("NEXT_REDIRECT:/login");

    mockSessionProfile({ userId: ADMIN_ID, role: "admin", accountStatus: "active" });
    const selfFd = new FormData();
    selfFd.set("user_id", ADMIN_ID);
    selfFd.set("account_status", "suspended");
    const selfResult = await setAccountStatusAction({}, selfFd);
    expect(selfResult.ok).toBe(false);
    expect(selfResult.error).toContain("own account status");
  });

  it("fails closed when consumeRateLimit errors", async () => {
    mockSessionProfile({ userId: ADMIN_ID, role: "admin", accountStatus: "active" });
    consumeRateLimitMock.mockRejectedValue(new Error("RPC error"));

    const dismissFd = new FormData();
    dismissFd.set("flag_id", FLAG_ID);
    const res1 = await dismissFlagAction({}, dismissFd);
    expect(res1.ok).toBe(false);

    const removeFd = new FormData();
    removeFd.set("flag_id", FLAG_ID);
    removeFd.set("report_id", REPORT_ID);
    const res2 = await removeFlaggedReportAction({}, removeFd);
    expect(res2.ok).toBe(false);

    const res3 = await runExpiryAction({});
    expect(res3.ok).toBe(false);
  });

  it("redirects non-admins and unauthenticated users in getAdminOverview and invokes exact RPCs for valid admin actions", async () => {
    mockSessionProfile({ userId: null });
    await expect(getAdminOverview()).rejects.toThrow("NEXT_REDIRECT:/login");

    mockSessionProfile({ userId: OTHER_USER_ID, role: "user", accountStatus: "active" });
    await expect(getAdminOverview()).rejects.toThrow("NEXT_REDIRECT:/dashboard");

    const rpcMock = vi.fn().mockResolvedValue({ data: 2, error: null });
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 59, resetAt: "" });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        getUser: async () => ({
          data: { user: { id: ADMIN_ID, email: "admin@example.com" } },
          error: null,
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                id: ADMIN_ID,
                display_name: "Admin",
                role: "admin",
                account_status: "active",
              },
              error: null,
            }),
          }),
        }),
      }),
      rpc: rpcMock,
    });

    const expiryRes = await runExpiryAction({});
    expect(expiryRes.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("expire_stale_reports");

    const removeFd = new FormData();
    removeFd.set("flag_id", FLAG_ID);
    removeFd.set("report_id", REPORT_ID);
    const removeRes = await removeFlaggedReportAction({}, removeFd);
    expect(removeRes.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("admin_moderate_report", {
      p_report_id: REPORT_ID,
      p_new_status: "rejected",
      p_reason: "Removed after flag review",
    });
    expect(rpcMock).toHaveBeenCalledWith("admin_moderate_flag", {
      p_flag_id: FLAG_ID,
      p_status: "actioned",
      p_notes: "Removed after flag review",
    });
  });
});
