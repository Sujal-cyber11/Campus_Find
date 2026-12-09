import { describe, expect, it } from "vitest";
import {
  getClaimStatusBadgeVariant,
  getClaimStatusLabel,
} from "@/lib/claims/presentation";
import type { ClaimStatus } from "@/lib/claims/queries";

describe("claims presentation helpers", () => {
  it("maps every ClaimStatus to its expected badge variant and label", () => {
    const cases: Array<{
      status: ClaimStatus;
      variant: ReturnType<typeof getClaimStatusBadgeVariant>;
      label: string;
    }> = [
      { status: "pending", variant: "pending", label: "Pending review" },
      { status: "accepted", variant: "active", label: "Accepted" },
      { status: "rejected", variant: "rejected", label: "Not accepted" },
      { status: "withdrawn", variant: "neutral", label: "Withdrawn" },
    ];

    for (const item of cases) {
      expect(getClaimStatusBadgeVariant(item.status)).toBe(item.variant);
      expect(getClaimStatusLabel(item.status)).toBe(item.label);
    }
  });
});
