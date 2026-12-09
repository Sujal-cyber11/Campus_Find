"use server";

import { revalidatePath } from "next/cache";
import {
  dismissFlagSchema,
  removeFlaggedReportSchema,
  setAccountStatusSchema,
} from "@/lib/admin/validation";
import { requireAdmin } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/rate-limit/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AdminActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

const ADMIN_ACTION_LIMIT = 60;
const ONE_HOUR_SECONDS = 3600;

function readStringField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function readOptionalField(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function checkAdminRateLimit(adminId: string): Promise<AdminActionState | null> {
  try {
    const res = await consumeRateLimit(
      `admin:action:user:${adminId}`,
      ADMIN_ACTION_LIMIT,
      ONE_HOUR_SECONDS,
    );
    if (!res.allowed) {
      return {
        ok: false,
        error: "Admin action rate limit reached for this hour. Please wait briefly.",
      };
    }
    return null;
  } catch {
    return {
      ok: false,
      error: "Admin moderation is temporarily unavailable. Please try again shortly.",
    };
  }
}

/**
 * Dismiss an open moderation flag via admin_moderate_flag RPC.
 */
export async function dismissFlagAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();

  const parsed = dismissFlagSchema.safeParse({
    flag_id: readStringField(formData, "flag_id"),
    notes: readOptionalField(formData, "notes"),
  });

  if (!parsed.success) {
    return { ok: false, error: "Invalid flag parameters." };
  }

  const rateLimited = await checkAdminRateLimit(admin.id);
  if (rateLimited) {
    return rateLimited;
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { ok: false, error: "Database connection unavailable." };
  }

  const { error } = await supabase.rpc("admin_moderate_flag", {
    p_flag_id: parsed.data.flag_id,
    p_status: "dismissed",
    p_notes: parsed.data.notes ?? "Dismissed by admin",
  });

  if (error) {
    return { ok: false, error: "Could not dismiss flag. Please verify permissions." };
  }

  revalidatePath("/admin");
  return { ok: true, message: "Flag dismissed." };
}

/**
 * Reject a flagged report via admin_moderate_report and mark the flag actioned via admin_moderate_flag.
 */
export async function removeFlaggedReportAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();

  const parsed = removeFlaggedReportSchema.safeParse({
    flag_id: readStringField(formData, "flag_id"),
    report_id: readStringField(formData, "report_id"),
    reason: readOptionalField(formData, "reason"),
  });

  if (!parsed.success) {
    return { ok: false, error: "Invalid report or flag identifier." };
  }

  const rateLimited = await checkAdminRateLimit(admin.id);
  if (rateLimited) {
    return rateLimited;
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { ok: false, error: "Database connection unavailable." };
  }

  const reason = parsed.data.reason ?? "Removed after flag review";

  const { error: reportError } = await supabase.rpc("admin_moderate_report", {
    p_report_id: parsed.data.report_id,
    p_new_status: "rejected",
    p_reason: reason,
  });

  if (reportError) {
    return {
      ok: false,
      error: "Could not remove report. Please try again.",
    };
  }

  const { error: flagError } = await supabase.rpc("admin_moderate_flag", {
    p_flag_id: parsed.data.flag_id,
    p_status: "actioned",
    p_notes: reason,
  });

  if (flagError) {
    revalidatePath("/admin");
    return {
      ok: false,
      error: "Report was removed, but the flag status could not be updated.",
    };
  }

  revalidatePath("/admin");
  revalidatePath(`/reports/${parsed.data.report_id}`);
  revalidatePath("/", "layout");

  return { ok: true, message: "Report rejected and flag marked actioned." };
}

/**
 * Suspend or re-activate a user account via admin_set_account_status RPC.
 */
export async function setAccountStatusAction(
  _prevState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();

  const parsed = setAccountStatusSchema.safeParse({
    user_id: readStringField(formData, "user_id"),
    account_status: readStringField(formData, "account_status"),
    reason: readOptionalField(formData, "reason"),
  });

  if (!parsed.success) {
    return { ok: false, error: "Invalid account status parameters." };
  }

  if (parsed.data.user_id === admin.id) {
    return { ok: false, error: "You cannot change your own account status." };
  }

  const rateLimited = await checkAdminRateLimit(admin.id);
  if (rateLimited) {
    return rateLimited;
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { ok: false, error: "Database connection unavailable." };
  }

  const { error } = await supabase.rpc("admin_set_account_status", {
    p_user_id: parsed.data.user_id,
    p_account_status: parsed.data.account_status,
    p_reason:
      parsed.data.reason ??
      `Account set to ${parsed.data.account_status} by admin`,
  });

  if (error) {
    return {
      ok: false,
      error: "Could not update user account status.",
    };
  }

  revalidatePath("/admin");
  return {
    ok: true,
    message:
      parsed.data.account_status === "suspended"
        ? "User account suspended."
        : "User account activated.",
  };
}

/**
 * Run lazy 60-day report expiration via expire_stale_reports RPC.
 */
export async function runExpiryAction(
  _prevState: AdminActionState,
): Promise<AdminActionState> {
  void _prevState;
  const admin = await requireAdmin();

  const rateLimited = await checkAdminRateLimit(admin.id);
  if (rateLimited) {
    return rateLimited;
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { ok: false, error: "Database connection unavailable." };
  }

  const { data, error } = await supabase.rpc("expire_stale_reports");
  if (error) {
    return {
      ok: false,
      error: "Could not expire stale reports right now.",
    };
  }

  const count = typeof data === "number" ? data : 0;
  revalidatePath("/admin");
  revalidatePath("/", "layout");

  return {
    ok: true,
    message: `Expiry complete: ${count} stale report(s) marked expired.`,
  };
}
