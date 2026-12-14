import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  headersMock,
  redirectMock,
  consumeRateLimitMock,
  createSupabaseServerClientMock,
  getPublicEnvMock,
} = vi.hoisted(() => ({
  headersMock: vi.fn(
    async () =>
      new Headers({
        "x-forwarded-for": "198.51.100.77",
        host: "evil.attacker.example",
        "x-forwarded-host": "evil.attacker.example",
      }),
  ),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  consumeRateLimitMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  getPublicEnvMock: vi.fn(() => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_demo",
    NEXT_PUBLIC_SITE_URL: "https://adgips-campus-find.vercel.app",
  })),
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

vi.mock("@/lib/env", () => ({
  getPublicEnv: getPublicEnvMock,
}));

import { GET as oauthCallbackGet } from "@/app/auth/callback/route";
import { googleSignInAction, logoutAction } from "@/lib/auth/actions";

describe("GET /auth/callback", () => {
  beforeEach(() => {
    createSupabaseServerClientMock.mockReset();
  });

  it("redirects to /login?error=oauth with Cache-Control: no-store when code is missing", async () => {
    const req = new Request("https://adgips-campus-find.vercel.app/auth/callback");
    const res = await oauthCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://adgips-campus-find.vercel.app/login?error=oauth",
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("redirects to /login?error=oauth with no provider error details when code exchange fails", async () => {
    const exchangeMock = vi.fn().mockResolvedValue({
      data: { session: null },
      error: { message: "bad_oauth_code_secret_detail" },
    });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: { exchangeCodeForSession: exchangeMock },
    });

    const req = new Request(
      "https://adgips-campus-find.vercel.app/auth/callback?code=auth-code-123&next=/reports/new",
    );
    const res = await oauthCallbackGet(req);

    expect(exchangeMock).toHaveBeenCalledWith("auth-code-123");
    const location = res.headers.get("location") ?? "";
    expect(location).toBe(
      "https://adgips-campus-find.vercel.app/login?error=oauth",
    );
    expect(location).not.toContain("bad_oauth_code_secret_detail");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("sanitizes unsafe next targets (//evil.com, https://evil.com, /\\evil.com) back to /dashboard", async () => {
    const exchangeMock = vi.fn().mockResolvedValue({
      data: { session: {} },
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: { exchangeCodeForSession: exchangeMock },
    });

    for (const unsafeNext of [
      "//evil.com",
      "https://evil.com/phish",
      "/\\evil.com",
    ]) {
      const req = new Request(
        `https://adgips-campus-find.vercel.app/auth/callback?code=ok-code&next=${encodeURIComponent(unsafeNext)}`,
      );
      const res = await oauthCallbackGet(req);

      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(
        "https://adgips-campus-find.vercel.app/dashboard",
      );
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("exchanges code and redirects to safe relative next path on success", async () => {
    const exchangeMock = vi.fn().mockResolvedValue({
      data: { session: {} },
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: { exchangeCodeForSession: exchangeMock },
    });

    const req = new Request(
      "https://adgips-campus-find.vercel.app/auth/callback?code=ok-code&next=%2Freports%2Fnew%3Ftype%3Dlost",
    );
    const res = await oauthCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://adgips-campus-find.vercel.app/reports/new?type=lost",
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("googleSignInAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    getPublicEnvMock.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("fails closed when consumeRateLimit throws and blocks when throttled", async () => {
    consumeRateLimitMock.mockRejectedValueOnce(new Error("RPC unavailable"));

    const fd = new FormData();
    fd.set("next", "/dashboard");
    const unavailableRes = await googleSignInAction({}, fd);
    expect(unavailableRes.error).toContain("temporarily unavailable");

    consumeRateLimitMock.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: "",
    });
    const throttledRes = await googleSignInAction({}, fd);
    expect(throttledRes.error).toContain("Too many sign-in attempts");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("builds redirectTo strictly from NEXT_PUBLIC_SITE_URL (ignoring spoofed headers) and redirects to provider URL", async () => {
    consumeRateLimitMock.mockResolvedValueOnce({
      allowed: true,
      remaining: 9,
      resetAt: "",
    });

    const signInWithOAuthMock = vi.fn().mockResolvedValue({
      data: {
        provider: "google",
        url: "https://accounts.google.com/o/oauth2/v2/auth?mock=1",
      },
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      auth: { signInWithOAuth: signInWithOAuthMock },
    });

    const fd = new FormData();
    fd.set("next", "/reports/new?type=found");

    await expect(googleSignInAction({}, fd)).rejects.toThrow(
      "NEXT_REDIRECT:https://accounts.google.com/o/oauth2/v2/auth?mock=1",
    );

    expect(consumeRateLimitMock).toHaveBeenCalledWith(
      "auth:oauth:ip:198.51.100.77",
      10,
      900,
    );
    expect(signInWithOAuthMock).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo:
          "https://adgips-campus-find.vercel.app/auth/callback?next=%2Freports%2Fnew%3Ftype%3Dfound",
      },
    });
  });

  it("returns generic error when signInWithOAuth returns an error", async () => {
    consumeRateLimitMock.mockResolvedValueOnce({
      allowed: true,
      remaining: 9,
      resetAt: "",
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({
      auth: {
        signInWithOAuth: vi.fn().mockResolvedValue({
          data: { provider: "google", url: null },
          error: { status: 400, code: "provider_disabled", name: "AuthApiError" },
        }),
      },
    });

    const res = await googleSignInAction({}, new FormData());
    expect(res.error).toBe(
      "Could not start Google sign-in right now. Please try again.",
    );
  });

  it("returns friendly error when auth environment is not configured", async () => {
    consumeRateLimitMock.mockResolvedValueOnce({
      allowed: true,
      remaining: 9,
      resetAt: "",
    });
    getPublicEnvMock.mockImplementationOnce(() => {
      throw new Error("Missing NEXT_PUBLIC_SITE_URL");
    });

    const res = await googleSignInAction({}, new FormData());
    expect(res.error).toBe("Authentication is not configured yet. Please try again later.");
  });
});

describe("logoutAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    createSupabaseServerClientMock.mockReset();
  });

  it("signs out through Supabase server client and redirects to /", async () => {
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      auth: { signOut: signOutMock },
    });

    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it("still redirects to / if Supabase client initialization throws", async () => {
    createSupabaseServerClientMock.mockRejectedValueOnce(new Error("env missing"));

    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT:/");
  });
});
