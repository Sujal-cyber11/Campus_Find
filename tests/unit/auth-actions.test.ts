import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  headersMock,
  redirectMock,
  consumeRateLimitMock,
  createSupabaseServerClientMock,
} = vi.hoisted(() => ({
  headersMock: vi.fn(async () => new Headers({ "x-forwarded-for": "203.0.113.5" })),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  consumeRateLimitMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/rate-limit/limiter", () => ({
  consumeRateLimit: consumeRateLimitMock,
  extractClientIp: (hdrs: Headers) =>
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
  RateLimitUnavailableError: class RateLimitUnavailableError extends Error {},
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

import { loginAction, signupAction } from "@/lib/auth/actions";

describe("auth server actions", () => {
  beforeEach(() => {
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    redirectMock.mockClear();
  });

  it("fails closed on login and signup when rate limiter errors without calling Supabase Auth", async () => {
    consumeRateLimitMock.mockRejectedValue(new Error("RPC down"));

    const loginFd = new FormData();
    loginFd.set("email", "student@example.com");
    loginFd.set("password", "validpassword123");
    const loginRes = await loginAction({}, loginFd);
    expect(loginRes.error).toContain("temporarily unavailable");

    const signupFd = new FormData();
    signupFd.set("displayName", "Aarav");
    signupFd.set("email", "student@example.com");
    signupFd.set("password", "validpassword123");
    const signupRes = await signupAction({}, signupFd);
    expect(signupRes.error).toContain("temporarily unavailable");

    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("blocks throttled login and signup attempts with rate-limit messages", async () => {
    consumeRateLimitMock.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: "",
    });

    const loginFd = new FormData();
    loginFd.set("email", "student@example.com");
    loginFd.set("password", "validpassword123");
    const loginRes = await loginAction({}, loginFd);
    expect(loginRes.error).toContain("Too many sign-in attempts");

    const signupFd = new FormData();
    signupFd.set("displayName", "Aarav");
    signupFd.set("email", "student@example.com");
    signupFd.set("password", "validpassword123");
    const signupRes = await signupAction({}, signupFd);
    expect(signupRes.error).toContain("Too many sign-up attempts");
  });

  it("signs out suspended accounts on login and blocks entry", async () => {
    consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      remaining: 9,
      resetAt: "",
    });
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: { id: "u1" } },
          error: null,
        }),
        signOut: signOutMock,
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { account_status: "suspended" },
              error: null,
            }),
          }),
        }),
      }),
    });

    const loginFd = new FormData();
    loginFd.set("email", "student@example.com");
    loginFd.set("password", "validpassword123");
    const res = await loginAction({}, loginFd);

    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(res.error).toContain("suspended");
  });

  it("redirects safely after valid login while sanitizing external next params", async () => {
    consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      remaining: 9,
      resetAt: "",
    });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: { id: "u1" } },
          error: null,
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { account_status: "active" },
              error: null,
            }),
          }),
        }),
      }),
    });

    const fd = new FormData();
    fd.set("email", "student@example.com");
    fd.set("password", "validpassword123");
    fd.set("next", "https://evil.example.com/phish");

    await expect(loginAction({}, fd)).rejects.toThrow("NEXT_REDIRECT:/dashboard");
  });
});
