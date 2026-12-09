import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createSupabaseAdminClientMock } = vi.hoisted(() => ({
  createSupabaseAdminClientMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: createSupabaseAdminClientMock,
}));

import {
  consumeRateLimit,
  extractClientIp,
  RateLimitUnavailableError,
} from "@/lib/rate-limit/limiter";

describe("extractClientIp", () => {
  it("returns the trimmed first IP from x-forwarded-for or 'unknown' when absent", () => {
    expect(extractClientIp(new Headers())).toBe("unknown");
    expect(extractClientIp(new Headers({ "x-forwarded-for": "   " }))).toBe(
      "unknown",
    );
    expect(
      extractClientIp(new Headers({ "x-forwarded-for": "203.0.113.9" })),
    ).toBe("203.0.113.9");
    expect(
      extractClientIp(
        new Headers({ "x-forwarded-for": " 198.51.100.4 , 10.0.0.1, 172.16.0.2 " }),
      ),
    ).toBe("198.51.100.4");
  });
});

describe("consumeRateLimit", () => {
  beforeEach(() => {
    createSupabaseAdminClientMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("returns allowed=true and remaining count when within quota", async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ allowed: true, remaining: 4, reset_at: "2026-12-09T12:00:00Z" }],
      error: null,
    });
    createSupabaseAdminClientMock.mockReturnValue({ rpc: rpcMock });

    const result = await consumeRateLimit("report:create:user:u1", 5, 3600);
    expect(rpcMock).toHaveBeenCalledWith("consume_rate_limit", {
      p_key: "report:create:user:u1",
      p_limit: 5,
      p_window_seconds: 3600,
    });
    expect(result).toEqual({
      allowed: true,
      remaining: 4,
      resetAt: "2026-12-09T12:00:00Z",
    });
  });

  it("returns allowed=false when quota is exceeded", async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ allowed: false, remaining: 0, reset_at: "2026-12-09T12:00:00Z" }],
      error: null,
    });
    createSupabaseAdminClientMock.mockReturnValue({ rpc: rpcMock });

    const result = await consumeRateLimit("auth:login:ip:1.2.3.4", 10, 900);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("fails closed with RateLimitUnavailableError when admin client, RPC, or payload fails", async () => {
    createSupabaseAdminClientMock.mockImplementationOnce(() => {
      throw new Error("Missing or invalid public environment variables: NEXT_PUBLIC_SUPABASE_URL");
    });
    await expect(consumeRateLimit("k", 5, 60)).rejects.toThrow(
      RateLimitUnavailableError,
    );

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "42883", message: "function does not exist" },
      }),
    });
    await expect(consumeRateLimit("k", 5, 60)).rejects.toThrow(
      RateLimitUnavailableError,
    );

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [],
        error: null,
      }),
    });
    await expect(consumeRateLimit("k", 5, 60)).rejects.toThrow(
      RateLimitUnavailableError,
    );

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [{ allowed: "yes", remaining: "4", reset_at: 123 }],
        error: null,
      }),
    });
    await expect(consumeRateLimit("k", 5, 60)).rejects.toThrow(
      RateLimitUnavailableError,
    );
  });
});
