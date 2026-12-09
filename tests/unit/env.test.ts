import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parsePublicEnv } from "@/lib/env";
import { parseServerEnv } from "@/lib/env.server";

describe("env validation", () => {
  it("accepts valid public and server env configurations", () => {
    const pub = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_demo",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    });
    expect(pub.NEXT_PUBLIC_SUPABASE_URL).toBe("https://demo.supabase.co");

    const srv = parseServerEnv({
      SUPABASE_SECRET_KEY: "sb_secret_demo",
      GEMINI_API_KEY: "",
      GEMINI_MODEL: undefined,
    });
    expect(srv.SUPABASE_SECRET_KEY).toBe("sb_secret_demo");
    expect(srv.GEMINI_API_KEY).toBeUndefined();
    expect(srv.GEMINI_MODEL).toBeUndefined();
  });

  it("lists missing or invalid variable names without leaking any values", () => {
    const secretLikeBadUrl = "ftp://leaked-secret-value-12345";
    let publicErr = "";
    try {
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: secretLikeBadUrl,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
        NEXT_PUBLIC_SITE_URL: undefined,
      });
    } catch (err) {
      publicErr = err instanceof Error ? err.message : String(err);
    }

    expect(publicErr).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(publicErr).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    expect(publicErr).toContain("NEXT_PUBLIC_SITE_URL");
    expect(publicErr).not.toContain("leaked-secret-value-12345");

    const badSecretValue = "   ";
    let serverErr = "";
    try {
      parseServerEnv({
        SUPABASE_SECRET_KEY: badSecretValue,
      });
    } catch (err) {
      serverErr = err instanceof Error ? err.message : String(err);
    }

    expect(serverErr).toContain("SUPABASE_SECRET_KEY");
  });
});
