import type { BadgeVariant } from "@/components/ui/badge";
import type { ClaimStatus } from "@/lib/claims/queries";

const CLAIM_BADGE_VARIANT: Record<ClaimStatus, BadgeVariant> = {
  accepted: "active",
  rejected: "rejected",
  withdrawn: "neutral",
  pending: "pending",
};

const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  accepted: "Accepted",
  rejected: "Not accepted",
  withdrawn: "Withdrawn",
  pending: "Pending review",
};

/**
 * Map a claim status value to its shared UI badge variant.
 */
export function getClaimStatusBadgeVariant(status: ClaimStatus): BadgeVariant {
  return CLAIM_BADGE_VARIANT[status];
}

/**
 * Return a human-readable label for a claim status.
 */
export function getClaimStatusLabel(status: ClaimStatus): string {
  return CLAIM_STATUS_LABEL[status];
}
