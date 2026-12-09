import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
}

export class RateLimitUnavailableError extends Error {
  constructor(message = "Rate limiting service is temporarily unavailable.") {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

/**
 * Extract the client IP from the first entry of x-forwarded-for.
 * Note: relies on Vercel's trusted reverse proxy setting/prepending the client IP in x-forwarded-for.
 */
export function extractClientIp(headersList: Headers): string {
  const forwarded = headersList.get("x-forwarded-for");
  if (!forwarded) {
    return "unknown";
  }
  const firstEntry = forwarded.split(",")[0]?.trim();
  return firstEntry && firstEntry.length > 0 ? firstEntry : "unknown";
}

/**
 * Atomically consume a Postgres rate-limit slot via consume_rate_limit RPC.
 * Fails closed by throwing RateLimitUnavailableError if the RPC fails.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    throw new RateLimitUnavailableError();
  }

  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    throw new RateLimitUnavailableError();
  }

  const row = data[0] as {
    allowed?: unknown;
    remaining?: unknown;
    reset_at?: unknown;
  };

  if (
    typeof row.allowed !== "boolean" ||
    typeof row.remaining !== "number" ||
    typeof row.reset_at !== "string"
  ) {
    throw new RateLimitUnavailableError();
  }

  return {
    allowed: row.allowed,
    remaining: row.remaining,
    resetAt: row.reset_at,
  };
}
