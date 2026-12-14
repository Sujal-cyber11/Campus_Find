import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { buildReportOnlyCsp } from "@/lib/security/csp";

describe("buildReportOnlyCsp", () => {
  it("includes derived Supabase origin in img-src, connect-src, and form-action", () => {
    const header = buildReportOnlyCsp({
      supabaseUrl: "https://iaqblysxpdxbthtooocp.supabase.co/rest/v1/",
      isDevelopment: false,
    });

    expect(header).toContain(
      "img-src 'self' data: blob: https://iaqblysxpdxbthtooocp.supabase.co",
    );
    expect(header).toContain(
      "connect-src 'self' https://iaqblysxpdxbthtooocp.supabase.co",
    );
    expect(header).toContain(
      "form-action 'self' https://accounts.google.com https://iaqblysxpdxbthtooocp.supabase.co",
    );
  });

  it("never includes a wildcard in script-src and omits unsafe-eval in production", () => {
    const prod = buildReportOnlyCsp({
      supabaseUrl: "https://demo.supabase.co",
      isDevelopment: false,
    });
    const dev = buildReportOnlyCsp({
      supabaseUrl: "https://demo.supabase.co",
      isDevelopment: true,
    });

    const prodScriptSrc = prod
      .split("; ")
      .find((part) => part.startsWith("script-src "));
    const devScriptSrc = dev
      .split("; ")
      .find((part) => part.startsWith("script-src "));

    expect(prodScriptSrc).toBe("script-src 'self' 'unsafe-inline'");
    expect(prodScriptSrc).not.toContain("*");
    expect(prodScriptSrc).not.toContain("'unsafe-eval'");

    expect(devScriptSrc).toBe("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(devScriptSrc).not.toContain("*");
  });

  it("produces a single-line valid header value and is emitted by nextConfig.headers()", async () => {
    const header = buildReportOnlyCsp({
      supabaseUrl: "https://demo.supabase.co",
      isDevelopment: false,
    });

    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toContain("default-src 'self'");
    expect(header).toContain("base-uri 'self'");
    expect(header).toContain("object-src 'none'");
    expect(header).toContain("frame-ancestors 'none'");
    expect(header).toContain("style-src 'self' 'unsafe-inline'");

    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();
    const globalRule = headerRules?.find((rule) => rule.source === "/:path*");
    const cspEntry = globalRule?.headers.find(
      (entry) => entry.key === "Content-Security-Policy-Report-Only",
    );
    expect(cspEntry?.value).toContain("default-src 'self'");
    expect(cspEntry?.value).toContain("frame-ancestors 'none'");
  });
});
