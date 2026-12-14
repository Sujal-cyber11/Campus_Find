import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  redirectMock,
  createServerClientMock,
  getPublicEnvMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  createServerClientMock: vi.fn(),
  getPublicEnvMock: vi.fn(() => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_demo",
    NEXT_PUBLIC_SITE_URL: "https://adgips-campus-find.vercel.app",
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

vi.mock("@/lib/env", () => ({
  getPublicEnv: getPublicEnvMock,
}));

import LoginPage from "@/app/(public)/login/page";
import SignupPage from "@/app/(public)/signup/page";
import { LoginForm } from "@/components/auth/login-form";
import { HeaderAuthFallback } from "@/components/layout/header-auth";
import { SiteFooter } from "@/components/layout/site-footer";
import { proxy } from "@/proxy";

describe("Google-only auth pages and navigation", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    createServerClientMock.mockReset();
    getPublicEnvMock.mockClear();
  });

  it("redirects /signup to /login", () => {
    expect(() => SignupPage()).toThrow("NEXT_REDIRECT:/login");
  });

  it("renders LoginPage with a single h1", () => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, { searchParams: Promise.resolve({}) }),
    );

    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain("Sign in to CampusFind");
  });

  it("renders LoginForm with only the Google sign-in button, helper text, and accessible alerts", () => {
    const html = renderToStaticMarkup(
      createElement(LoginForm, {
        nextPath: "/reports/new?type=found",
        oauthErrorNotice: true,
        suspendedNotice: true,
      }),
    );

    expect(html).toContain("Continue with Google");
    expect(html).toContain("Sign in with your Google account. We only use your name and email.");
    expect(html).toContain('name="next" value="/reports/new?type=found"');
    expect(html).toContain("focus-visible:ring-2");
    expect(html.match(/role="alert"/g)).toHaveLength(2);
    expect(html).toContain("Google sign-in failed");
    expect(html).toContain("Account suspended");

    expect(html.match(/<input\b/g)).toHaveLength(1);
    expect(html).toContain('type="hidden"');
    expect(html).not.toContain('type="email"');
    expect(html).not.toContain("/signup");
    expect(html).not.toContain("Sign up");
  });

  it("exposes a single Sign in entry point with no /signup links in header fallback and footer", () => {
    const footerHtml = renderToStaticMarkup(createElement(SiteFooter));
    const headerFallbackHtml = renderToStaticMarkup(createElement(HeaderAuthFallback));

    expect(footerHtml).toContain('href="/login"');
    expect(footerHtml).toContain("Sign in");
    expect(footerHtml).not.toContain("/signup");

    expect(headerFallbackHtml).toContain('href="/login"');
    expect(headerFallbackHtml).toContain("Sign in");
    expect(headerFallbackHtml).not.toContain("/signup");
  });

  it("redirects logged-out visitors from /reports/new to /login preserving the next query param", async () => {
    createServerClientMock.mockReturnValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    });

    const req = new NextRequest("https://adgips-campus-find.vercel.app/reports/new?type=lost");
    const res = await proxy(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://adgips-campus-find.vercel.app/login?next=%2Freports%2Fnew%3Ftype%3Dlost",
    );
  });
});
