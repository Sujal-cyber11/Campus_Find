import "server-only";
import { consumeRateLimit } from "@/lib/rate-limit/limiter";

export const GEMINI_UNAVAILABLE_MESSAGE =
  "AI suggestions are unavailable right now. You can continue manually.";

export const GEMINI_USER_HOURLY_LIMIT = 15;
export const GEMINI_USER_WINDOW_SECONDS = 3600;
export const GEMINI_MODEL_MINUTE_LIMIT = 14;
export const GEMINI_MODEL_MINUTE_WINDOW_SECONDS = 60;
export const GEMINI_MODEL_DAY_LIMIT = 450;
export const GEMINI_MODEL_DAY_WINDOW_SECONDS = 86_400;

export type GeminiBudgetReason = "user_limit" | "busy" | "daily_limit" | "error";

export type GeminiBudgetResult =
  | { ok: true }
  | { ok: false; reason: GeminiBudgetReason; message: string };

/**
 * Enforce global per-minute and per-day quotas for a specific Gemini model.
 * Fails closed on any RPC or storage error.
 */
export async function acquireModelQuota(model: string): Promise<GeminiBudgetResult> {
  const cleanModel = model.trim();
  if (!cleanModel) {
    return { ok: false, reason: "error", message: GEMINI_UNAVAILABLE_MESSAGE };
  }

  try {
    const minuteCheck = await consumeRateLimit(
      `gemini:min:${cleanModel}`,
      GEMINI_MODEL_MINUTE_LIMIT,
      GEMINI_MODEL_MINUTE_WINDOW_SECONDS,
    );
    if (!minuteCheck.allowed) {
      return { ok: false, reason: "busy", message: GEMINI_UNAVAILABLE_MESSAGE };
    }

    const dayCheck = await consumeRateLimit(
      `gemini:day:${cleanModel}`,
      GEMINI_MODEL_DAY_LIMIT,
      GEMINI_MODEL_DAY_WINDOW_SECONDS,
    );
    if (!dayCheck.allowed) {
      return {
        ok: false,
        reason: "daily_limit",
        message: GEMINI_UNAVAILABLE_MESSAGE,
      };
    }

    return { ok: true };
  } catch {
    return { ok: false, reason: "error", message: GEMINI_UNAVAILABLE_MESSAGE };
  }
}

/**
 * Acquire per-user and global per-model Gemini budgets in strict order:
 * 1) gemini:user:<id> (15/hr), 2) gemini:min:<model> (14/min), 3) gemini:day:<model> (450/day).
 * Fails closed on any limiter error.
 */
export async function acquireGeminiBudget(
  userId: string,
  model?: string,
): Promise<GeminiBudgetResult> {
  const targetModel = (model ?? process.env.GEMINI_MODEL ?? "").trim();
  if (!userId || !targetModel) {
    return { ok: false, reason: "error", message: GEMINI_UNAVAILABLE_MESSAGE };
  }

  try {
    const userCheck = await consumeRateLimit(
      `gemini:user:${userId}`,
      GEMINI_USER_HOURLY_LIMIT,
      GEMINI_USER_WINDOW_SECONDS,
    );
    if (!userCheck.allowed) {
      return {
        ok: false,
        reason: "user_limit",
        message: GEMINI_UNAVAILABLE_MESSAGE,
      };
    }
  } catch {
    return { ok: false, reason: "error", message: GEMINI_UNAVAILABLE_MESSAGE };
  }

  return acquireModelQuota(targetModel);
}
