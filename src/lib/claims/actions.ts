"use server";

import { revalidatePath } from "next/cache";
import { requireActiveUser } from "@/lib/auth/session";
import {
  claimSchema,
  flagSchema,
  resolveReportSchema,
  reviewSchema,
  withdrawClaimSchema,
} from "@/lib/claims/validation";
import { buildClaimNotification } from "@/lib/notifications/builders";
import {
  createNotification,
  insertServerNotifications,
} from "@/lib/notifications/service";
import { consumeRateLimit } from "@/lib/rate-limit/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ClaimActionState {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

const CLAIM_SUBMIT_LIMIT = 5;
const CLAIM_REVIEW_LIMIT = 20;
const FLAG_LIMIT = 10;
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

async function safeCheckRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; unavailable: boolean }> {
  try {
    const res = await consumeRateLimit(key, limit, windowSeconds);
    return { allowed: res.allowed, unavailable: false };
  } catch {
    return { allowed: false, unavailable: true };
  }
}

/**
 * Submit an ownership claim against an active/matched/claim_pending found report.
 * Uses the caller's cookie-based server client so claims_insert_claimant RLS applies.
 */
export async function submitClaimAction(
  _prevState: ClaimActionState,
  formData: FormData,
): Promise<ClaimActionState> {
  const user = await requireActiveUser();

  const parsed = claimSchema.safeParse({
    report_id: readStringField(formData, "report_id"),
    evidence_text: readStringField(formData, "evidence_text"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted error below.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const rateLimit = await safeCheckRateLimit(
    `claim:submit:user:${user.id}`,
    CLAIM_SUBMIT_LIMIT,
    ONE_HOUR_SECONDS,
  );
  if (rateLimit.unavailable) {
    return {
      ok: false,
      error: "Claim submission is temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "You have reached the hourly limit for submitting claims. Please wait and try again.",
    };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      error: "Claim submission is temporarily unavailable. Please try again shortly.",
    };
  }

  const { data: reportRow, error: reportError } = await supabase
    .from("reports")
    .select("id, user_id, type, status, title")
    .eq("id", parsed.data.report_id)
    .maybeSingle();

  if (reportError || !reportRow) {
    return {
      ok: false,
      error: "This report could not be found or is no longer open for claims.",
    };
  }

  if (reportRow.user_id === user.id) {
    return {
      ok: false,
      error: "You cannot submit a claim on your own report.",
    };
  }

  if (
    reportRow.type !== "found" ||
    (reportRow.status !== "active" &&
      reportRow.status !== "matched" &&
      reportRow.status !== "claim_pending")
  ) {
    return {
      ok: false,
      error: "This report is not open for ownership claims.",
    };
  }

  const { error: insertError } = await supabase.from("claims").insert({
    report_id: parsed.data.report_id,
    claimant_id: user.id,
    evidence_text: parsed.data.evidence_text,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        ok: false,
        error: "You have already submitted a claim for this item.",
      };
    }
    if (insertError.code === "42501" || insertError.code === "P0001") {
      return {
        ok: false,
        error: "This report is not eligible for claims right now.",
      };
    }
    return {
      ok: false,
      error: "Could not submit your claim right now. Please try again.",
    };
  }

  try {
    const payload = buildClaimNotification({
      userId: String(reportRow.user_id),
      event: "claim_received",
      reportId: String(reportRow.id),
      publicReportTitle: String(reportRow.title),
    });
    await createNotification({
      userId: payload.user_id,
      kind: payload.kind,
      title: payload.title,
      body: payload.body,
      linkPath: payload.link_path,
    });
  } catch {
    // Non-blocking: claim is already saved.
  }

  revalidatePath(`/reports/${parsed.data.report_id}`);
  revalidatePath("/", "layout");

  return {
    ok: true,
    message: "Your claim has been sent privately to the finder.",
  };
}

/**
 * Review (accept or reject) a pending claim on a report owned by the signed-in user
 * using the SECURITY DEFINER RPC review_claim_by_owner.
 */
export async function reviewClaimAction(
  _prevState: ClaimActionState,
  formData: FormData,
): Promise<ClaimActionState> {
  const user = await requireActiveUser();

  const parsed = reviewSchema.safeParse({
    claim_id: readStringField(formData, "claim_id"),
    decision: readStringField(formData, "decision"),
    reviewer_note: readOptionalField(formData, "reviewer_note"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please enter a valid review decision and optional note (max 300 characters).",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const rateLimit = await safeCheckRateLimit(
    `claim:review:user:${user.id}`,
    CLAIM_REVIEW_LIMIT,
    ONE_HOUR_SECONDS,
  );
  if (rateLimit.unavailable) {
    return {
      ok: false,
      error: "Claim review is temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "You have reached the hourly review limit. Please wait and try again.",
    };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      error: "Claim review is temporarily unavailable. Please try again shortly.",
    };
  }

  const { data: claimRow, error: claimError } = await supabase
    .from("claims")
    .select("id, report_id, claimant_id, status")
    .eq("id", parsed.data.claim_id)
    .maybeSingle();

  if (claimError || !claimRow) {
    return {
      ok: false,
      error: "Claim not found or you do not have permission to review it.",
    };
  }

  const { data: reportRow, error: reportError } = await supabase
    .from("reports")
    .select("id, user_id, title")
    .eq("id", claimRow.report_id)
    .maybeSingle();

  if (reportError || !reportRow || reportRow.user_id !== user.id) {
    return {
      ok: false,
      error: "Only the report owner can review claims on this report.",
    };
  }

  const { data: reviewResult, error: rpcError } = await supabase.rpc(
    "review_claim_by_owner",
    {
      p_claim_id: parsed.data.claim_id,
      p_decision: parsed.data.decision,
      p_reviewer_note: parsed.data.reviewer_note ?? null,
    },
  );

  if (rpcError) {
    return {
      ok: false,
      error: "Could not review this claim. Only pending claims can be accepted or rejected.",
    };
  }

  const publicTitle = String(reportRow.title);
  const reportId = String(reportRow.id);

  try {
    const notifications = [
      buildClaimNotification({
        userId: String(claimRow.claimant_id),
        event:
          parsed.data.decision === "accepted"
            ? "claim_accepted"
            : "claim_rejected",
        reportId,
        publicReportTitle: publicTitle,
      }),
    ];

    const firstRow = Array.isArray(reviewResult)
      ? (reviewResult[0] as { rejected_claim_ids?: unknown } | undefined)
      : undefined;
    const autoRejectedIds = Array.isArray(firstRow?.rejected_claim_ids)
      ? firstRow.rejected_claim_ids.filter(
          (id): id is string => typeof id === "string",
        )
      : [];

    if (parsed.data.decision === "accepted" && autoRejectedIds.length > 0) {
      const { data: autoRejectedClaims } = await supabase
        .from("claims")
        .select("id, claimant_id")
        .in("id", autoRejectedIds);

      if (Array.isArray(autoRejectedClaims)) {
        for (const otherClaim of autoRejectedClaims) {
          notifications.push(
            buildClaimNotification({
              userId: String(otherClaim.claimant_id),
              event: "claim_rejected",
              reportId,
              publicReportTitle: publicTitle,
            }),
          );
        }
      }
    }

    await insertServerNotifications(notifications);
  } catch {
    // Non-blocking: claim review transaction already committed.
  }

  revalidatePath(`/reports/${reportId}`);
  revalidatePath("/", "layout");

  return {
    ok: true,
    message:
      parsed.data.decision === "accepted"
        ? "Claim accepted. The claimant can now see your handover instructions."
        : "Claim rejected.",
  };
}

/**
 * Withdraw a pending claim via the SECURITY DEFINER RPC withdraw_claim_by_claimant.
 */
export async function withdrawClaimAction(
  _prevState: ClaimActionState,
  formData: FormData,
): Promise<ClaimActionState> {
  const user = await requireActiveUser();

  const parsed = withdrawClaimSchema.safeParse({
    claim_id: readStringField(formData, "claim_id"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid claim identifier.",
    };
  }

  const rateLimit = await safeCheckRateLimit(
    `claim:withdraw:user:${user.id}`,
    CLAIM_REVIEW_LIMIT,
    ONE_HOUR_SECONDS,
  );
  if (rateLimit.unavailable) {
    return {
      ok: false,
      error: "Unable to withdraw claim right now. Please try again shortly.",
    };
  }
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Too many claim updates this hour. Please wait and try again.",
    };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      error: "Unable to withdraw claim right now. Please try again shortly.",
    };
  }

  const { data: claimRow } = await supabase
    .from("claims")
    .select("id, report_id, claimant_id")
    .eq("id", parsed.data.claim_id)
    .eq("claimant_id", user.id)
    .maybeSingle();

  const { error: rpcError } = await supabase.rpc("withdraw_claim_by_claimant", {
    p_claim_id: parsed.data.claim_id,
  });

  if (rpcError) {
    return {
      ok: false,
      error: "Could not withdraw this claim. Only pending claims can be withdrawn.",
    };
  }

  if (claimRow?.report_id) {
    revalidatePath(`/reports/${String(claimRow.report_id)}`);
  }
  revalidatePath("/", "layout");

  return {
    ok: true,
    message: "Your claim has been withdrawn.",
  };
}

/**
 * Resolve a found report as handed over via resolve_report_by_owner after an accepted claim exists,
 * and notify the accepted claimant.
 */
export async function resolveReportAction(
  _prevState: ClaimActionState,
  formData: FormData,
): Promise<ClaimActionState> {
  const user = await requireActiveUser();

  const parsed = resolveReportSchema.safeParse({
    report_id: readStringField(formData, "report_id"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid report identifier.",
    };
  }

  const rateLimit = await safeCheckRateLimit(
    `claim:review:user:${user.id}`,
    CLAIM_REVIEW_LIMIT,
    ONE_HOUR_SECONDS,
  );
  if (rateLimit.unavailable) {
    return {
      ok: false,
      error: "Unable to confirm handover right now. Please try again shortly.",
    };
  }
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Too many review actions this hour. Please wait and try again.",
    };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      error: "Unable to confirm handover right now. Please try again shortly.",
    };
  }

  const { data: reportRow, error: reportError } = await supabase
    .from("reports")
    .select("id, user_id, title, status")
    .eq("id", parsed.data.report_id)
    .maybeSingle();

  if (reportError || !reportRow || reportRow.user_id !== user.id) {
    return {
      ok: false,
      error: "Only the report owner can confirm handover.",
    };
  }

  const { data: acceptedClaim, error: acceptedError } = await supabase
    .from("claims")
    .select("id, claimant_id")
    .eq("report_id", parsed.data.report_id)
    .eq("status", "accepted")
    .maybeSingle();

  if (acceptedError || !acceptedClaim) {
    return {
      ok: false,
      error: "Accept a verified ownership claim before marking the item as handed over.",
    };
  }

  const { error: rpcError } = await supabase.rpc("resolve_report_by_owner", {
    p_report_id: parsed.data.report_id,
  });

  if (rpcError) {
    return {
      ok: false,
      error: "Could not mark this report as handed over right now.",
    };
  }

  try {
    const payload = buildClaimNotification({
      userId: String(acceptedClaim.claimant_id),
      event: "handover_confirmed",
      reportId: String(reportRow.id),
      publicReportTitle: String(reportRow.title),
    });
    await createNotification({
      userId: payload.user_id,
      kind: payload.kind,
      title: payload.title,
      body: payload.body,
      linkPath: payload.link_path,
    });
  } catch {
    // Non-blocking: report resolution already committed.
  }

  revalidatePath(`/reports/${parsed.data.report_id}`);
  revalidatePath("/", "layout");

  return {
    ok: true,
    message: "Handover confirmed. The report is now resolved.",
  };
}

/**
 * Flag a report for moderator review via the caller's cookie-based server client (flags_insert_own RLS).
 */
export async function flagReportAction(
  _prevState: ClaimActionState,
  formData: FormData,
): Promise<ClaimActionState> {
  const user = await requireActiveUser();

  const parsed = flagSchema.safeParse({
    report_id: readStringField(formData, "report_id"),
    reason: readStringField(formData, "reason"),
    details: readOptionalField(formData, "details"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted error below.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const rateLimit = await safeCheckRateLimit(
    `flag:create:user:${user.id}`,
    FLAG_LIMIT,
    ONE_HOUR_SECONDS,
  );
  if (rateLimit.unavailable) {
    return {
      ok: false,
      error: "Flagging is temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "You have reached the hourly limit for flagging reports. Please wait and try again.",
    };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      error: "Flagging is temporarily unavailable. Please try again shortly.",
    };
  }

  const { data: reportRow } = await supabase
    .from("reports")
    .select("id, user_id")
    .eq("id", parsed.data.report_id)
    .maybeSingle();

  if (!reportRow) {
    return {
      ok: false,
      error: "This report could not be found.",
    };
  }

  if (reportRow.user_id === user.id) {
    return {
      ok: false,
      error: "You cannot flag your own report.",
    };
  }

  const { error: insertError } = await supabase.from("flags").insert({
    report_id: parsed.data.report_id,
    reporter_id: user.id,
    reason: parsed.data.reason,
    details: parsed.data.details ?? null,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        ok: false,
        error: "You have already reported a problem with this listing.",
      };
    }
    if (insertError.code === "42501") {
      return {
        ok: false,
        error: "You cannot flag your own report.",
      };
    }
    return {
      ok: false,
      error: "Could not submit your flag right now. Please try again.",
    };
  }

  revalidatePath(`/reports/${parsed.data.report_id}`);

  return {
    ok: true,
    message: "Thank you. Moderators have received your report.",
  };
}
