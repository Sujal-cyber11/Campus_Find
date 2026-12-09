import "server-only";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { parseReportId } from "@/lib/reports/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ClaimStatus = "pending" | "accepted" | "rejected" | "withdrawn";

export interface ClaimantOwnClaim {
  id: string;
  reportId: string;
  evidenceText: string;
  status: ClaimStatus;
  handoverNoteSnapshot: string | null;
  reviewerNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface OwnedReportClaimItem {
  claimId: string;
  reportId: string;
  claimantId: string;
  claimantDisplayName: string;
  evidenceText: string;
  status: ClaimStatus;
  reviewerNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface ReportViewerContext {
  isSignedIn: boolean;
  isOwner: boolean;
  ownClaim: ClaimantOwnClaim | null;
  ownedReportClaims: OwnedReportClaimItem[];
  hasAcceptedClaim: boolean;
  hasFlagged: boolean;
}

const VALID_CLAIM_STATUSES = new Set<ClaimStatus>([
  "pending",
  "accepted",
  "rejected",
  "withdrawn",
]);

function normalizeClaimStatus(value: unknown): ClaimStatus {
  return typeof value === "string" && VALID_CLAIM_STATUSES.has(value as ClaimStatus)
    ? (value as ClaimStatus)
    : "pending";
}

/**
 * Resolve all authenticated, claim, owner-review, and flag states for /reports/[id]
 * strictly on the server using the caller's cookie-based client (RLS + SECURITY DEFINER RPCs).
 */
export async function getReportViewerContext(
  reportId: string,
): Promise<ReportViewerContext> {
  const validId = parseReportId(reportId);
  if (!validId) {
    return {
      isSignedIn: false,
      isOwner: false,
      ownClaim: null,
      ownedReportClaims: [],
      hasAcceptedClaim: false,
      hasFlagged: false,
    };
  }

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return {
      isSignedIn: false,
      isOwner: false,
      ownClaim: null,
      ownedReportClaims: [],
      hasAcceptedClaim: false,
      hasFlagged: false,
    };
  }

  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      isSignedIn: true,
      isOwner: false,
      ownClaim: null,
      ownedReportClaims: [],
      hasAcceptedClaim: false,
      hasFlagged: false,
    };
  }

  const { data: ownershipRow } = await supabase
    .from("reports")
    .select("id, user_id")
    .eq("id", validId)
    .maybeSingle();

  const isOwner = Boolean(ownershipRow && ownershipRow.user_id === currentUser.id);

  if (isOwner) {
    const { data: rpcRows } = await supabase.rpc("get_claims_for_owned_report", {
      p_report_id: validId,
    });

    const ownedReportClaims: OwnedReportClaimItem[] = Array.isArray(rpcRows)
      ? rpcRows.map((row: Record<string, unknown>) => ({
          claimId: String(row.claim_id),
          reportId: String(row.report_id),
          claimantId: String(row.claimant_id),
          claimantDisplayName:
            typeof row.claimant_display_name === "string"
              ? row.claimant_display_name
              : "Student",
          evidenceText: String(row.evidence_text),
          status: normalizeClaimStatus(row.status),
          reviewerNote:
            typeof row.reviewer_note === "string" && row.reviewer_note.length > 0
              ? row.reviewer_note
              : null,
          createdAt: String(row.created_at),
          reviewedAt:
            typeof row.reviewed_at === "string" ? row.reviewed_at : null,
        }))
      : [];

    return {
      isSignedIn: true,
      isOwner: true,
      ownClaim: null,
      ownedReportClaims,
      hasAcceptedClaim: ownedReportClaims.some((c) => c.status === "accepted"),
      hasFlagged: false,
    };
  }

  const [{ data: claimRow }, { data: flagRow }] = await Promise.all([
    supabase
      .from("claims")
      .select(
        "id, report_id, evidence_text, status, handover_note_snapshot, reviewer_note, created_at, reviewed_at",
      )
      .eq("report_id", validId)
      .eq("claimant_id", currentUser.id)
      .maybeSingle(),
    supabase
      .from("flags")
      .select("id")
      .eq("report_id", validId)
      .eq("reporter_id", currentUser.id)
      .maybeSingle(),
  ]);

  const ownClaim: ClaimantOwnClaim | null = claimRow
    ? {
        id: String(claimRow.id),
        reportId: String(claimRow.report_id),
        evidenceText: String(claimRow.evidence_text),
        status: normalizeClaimStatus(claimRow.status),
        handoverNoteSnapshot:
          typeof claimRow.handover_note_snapshot === "string" &&
          claimRow.handover_note_snapshot.length > 0
            ? claimRow.handover_note_snapshot
            : null,
        reviewerNote:
          typeof claimRow.reviewer_note === "string" &&
          claimRow.reviewer_note.length > 0
            ? claimRow.reviewer_note
            : null,
        createdAt: String(claimRow.created_at),
        reviewedAt:
          typeof claimRow.reviewed_at === "string" ? claimRow.reviewed_at : null,
      }
    : null;

  return {
    isSignedIn: true,
    isOwner: false,
    ownClaim,
    ownedReportClaims: [],
    hasAcceptedClaim: false,
    hasFlagged: Boolean(flagRow),
  };
}
