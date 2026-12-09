"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  withdrawClaimAction,
  type ClaimActionState,
} from "@/lib/claims/actions";
import type { ClaimantOwnClaim } from "@/lib/claims/queries";
import { formatDateLabel } from "@/lib/utils";

interface ClaimStatusCardProps {
  claim: ClaimantOwnClaim;
  handoverMethodLabel: string | null;
  reportResolved: boolean;
}

const INITIAL_STATE: ClaimActionState = {};

export function ClaimStatusCard({
  claim,
  handoverMethodLabel,
  reportResolved,
}: ClaimStatusCardProps) {
  const [state, formAction, isPending] = useActionState(
    withdrawClaimAction,
    INITIAL_STATE,
  );

  const badgeVariant =
    claim.status === "accepted"
      ? "active"
      : claim.status === "rejected"
        ? "rejected"
        : claim.status === "withdrawn"
          ? "neutral"
          : "pending";

  const statusLabel =
    claim.status === "accepted"
      ? "Accepted"
      : claim.status === "rejected"
        ? "Not accepted"
        : claim.status === "withdrawn"
          ? "Withdrawn"
          : "Pending review";

  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
        <div>
          <h2 className="text-base font-bold text-navy">Your ownership claim</h2>
          <p className="text-xs text-muted">
            Submitted {formatDateLabel(claim.createdAt)}
          </p>
        </div>
        <Badge variant={badgeVariant}>{statusLabel}</Badge>
      </div>

      {state.error && (
        <Alert variant="error" title="Action failed">
          {state.error}
        </Alert>
      )}

      {claim.status === "pending" && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-ink">Waiting for the finder</p>
          <p className="text-xs text-muted">
            The finder is reviewing your private evidence. You will receive a
            notification when they respond.
          </p>
          <form action={formAction}>
            <input type="hidden" name="claim_id" value={claim.id} />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              loading={isPending}
            >
              {isPending ? "Withdrawing..." : "Withdraw claim"}
            </Button>
          </form>
        </div>
      )}

      {claim.status === "rejected" && (
        <div className="space-y-2">
          <p className="text-sm text-ink">
            Your claim was not accepted by the finder for this item.
          </p>
          {claim.reviewerNote && (
            <div className="rounded-xl border border-border-subtle bg-subtle p-3 text-sm">
              <p className="text-xs font-semibold text-muted">Finder note</p>
              <p className="mt-1 whitespace-pre-line text-ink">
                {claim.reviewerNote}
              </p>
            </div>
          )}
        </div>
      )}

      {claim.status === "accepted" && (
        <div className="space-y-3">
          <Alert
            variant="success"
            title={reportResolved ? "Handover confirmed" : "Your claim was accepted"}
          >
            Meet in a public place on campus.
          </Alert>

          {handoverMethodLabel && (
            <div className="text-sm">
              <p className="text-xs font-medium text-muted">Handover method</p>
              <p className="font-semibold text-ink">{handoverMethodLabel}</p>
            </div>
          )}

          <div className="rounded-xl border border-found-border bg-found-soft/50 p-3.5 text-sm">
            <p className="text-xs font-semibold text-found-ink">
              Handover instructions
            </p>
            <p className="mt-1 whitespace-pre-line text-ink">
              {claim.handoverNoteSnapshot ??
                "The finder did not include extra handover notes. Coordinate carefully at a public campus location."}
            </p>
          </div>

          {claim.reviewerNote && (
            <div className="rounded-xl border border-border-subtle bg-subtle p-3 text-sm">
              <p className="text-xs font-semibold text-muted">Finder note</p>
              <p className="mt-1 whitespace-pre-line text-ink">
                {claim.reviewerNote}
              </p>
            </div>
          )}
        </div>
      )}

      {claim.status === "withdrawn" && (
        <p className="text-sm text-muted">
          You withdrew this ownership claim.
        </p>
      )}
    </Card>
  );
}
