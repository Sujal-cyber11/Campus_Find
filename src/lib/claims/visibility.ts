import type { ReportStatus, ReportType } from "@/lib/reports/constants";

export type ClaimPanelVisibility = "claim_form" | "login_prompt" | "none";

const CLAIMABLE_STATUSES = new Set<ReportStatus>([
  "active",
  "matched",
  "claim_pending",
]);

/**
 * Pure server-side rule determining whether the "This is mine" claim form,
 * a login prompt, or nothing should be shown for a report.
 */
export function determineClaimPanelState(params: {
  reportType: ReportType;
  reportStatus: ReportStatus;
  isSignedIn: boolean;
  isOwner: boolean;
  hasExistingClaim: boolean;
}): ClaimPanelVisibility {
  if (params.reportType !== "found") {
    return "none";
  }

  if (!CLAIMABLE_STATUSES.has(params.reportStatus)) {
    return "none";
  }

  if (!params.isSignedIn) {
    return "login_prompt";
  }

  if (params.isOwner || params.hasExistingClaim) {
    return "none";
  }

  return "claim_form";
}

/**
 * Determine whether a user can submit a "Report a problem" flag on a report.
 * Never shown to logged-out visitors or the report's owner.
 */
export function canUserFlagReport(params: {
  isSignedIn: boolean;
  isOwner: boolean;
}): boolean {
  return params.isSignedIn && !params.isOwner;
}
