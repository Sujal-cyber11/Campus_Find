"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  resolveReportAction,
  reviewClaimAction,
  type ClaimActionState,
} from "@/lib/claims/actions";
import type { OwnedReportClaimItem } from "@/lib/claims/queries";
import type { ReportStatus } from "@/lib/reports/constants";
import { formatDateLabel } from "@/lib/utils";

interface OwnerClaimsPanelProps {
  reportId: string;
  reportStatus: ReportStatus;
  claims: ReadonlyArray<OwnedReportClaimItem>;
  hasAcceptedClaim: boolean;
}

const INITIAL_STATE: ClaimActionState = {};

function ClaimReviewRow({ claim }: { claim: OwnedReportClaimItem }) {
  const [state, formAction, isPending] = useActionState(
    reviewClaimAction,
    INITIAL_STATE,
  );
  const [note, setNote] = useState("");

  const noteError = state.fieldErrors?.reviewer_note?.[0];

  const badgeVariant =
    claim.status === "accepted"
      ? "active"
      : claim.status === "rejected"
        ? "rejected"
        : claim.status === "withdrawn"
          ? "neutral"
          : "pending";

  const statusText =
    claim.status === "accepted"
      ? "Accepted"
      : claim.status === "rejected"
        ? "Rejected"
        : claim.status === "withdrawn"
          ? "Withdrawn"
          : "Pending";

  return (
    <div className="space-y-3 rounded-xl border border-border-subtle bg-subtle/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-ink">
            {claim.claimantDisplayName}
          </p>
          <p className="text-xs text-muted">
            Submitted {formatDateLabel(claim.createdAt)}
          </p>
        </div>
        <Badge variant={badgeVariant}>{statusText}</Badge>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface p-3">
        <p className="text-xs font-medium text-muted">Submitted evidence</p>
        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">
          {claim.evidenceText}
        </p>
      </div>

      {claim.reviewerNote && (
        <p className="text-xs text-muted">
          <span className="font-semibold">Your note:</span> {claim.reviewerNote}
        </p>
      )}

      {state.error && (
        <Alert variant="error" title="Could not update claim">
          {state.error}
        </Alert>
      )}

      {claim.status === "pending" && (
        <form action={formAction} noValidate className="space-y-3 pt-1">
          <input type="hidden" name="claim_id" value={claim.claimId} />

          <Field
            label="Optional note to claimant"
            htmlFor={`reviewer-note-${claim.claimId}`}
            hint="Max 300 characters. Do not share phone numbers or personal contact details."
            error={noteError}
          >
            <Input
              id={`reviewer-note-${claim.claimId}`}
              name="reviewer_note"
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g., where to verify)"
              aria-invalid={noteError ? true : undefined}
            />
          </Field>

          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              name="decision"
              value="accepted"
              variant="found"
              size="sm"
              loading={isPending}
            >
              Accept
            </Button>
            <Button
              type="submit"
              name="decision"
              value="rejected"
              variant="secondary"
              size="sm"
              loading={isPending}
            >
              Reject
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function OwnerClaimsPanel({
  reportId,
  reportStatus,
  claims,
  hasAcceptedClaim,
}: OwnerClaimsPanelProps) {
  const [resolveState, resolveAction, isResolving] = useActionState(
    resolveReportAction,
    INITIAL_STATE,
  );

  return (
    <Card className="space-y-4 border-navy/20 bg-surface p-6">
      <div className="border-b border-border pb-3">
        <h2 className="text-base font-bold text-navy">Claims on this report</h2>
        <p className="mt-1 text-xs text-muted">
          Check the evidence against the item you have. Do not share private
          details with claimants.
        </p>
      </div>

      {hasAcceptedClaim && reportStatus !== "resolved" && (
        <div className="space-y-3 rounded-xl border border-found-border bg-found-soft p-4">
          <p className="text-sm font-semibold text-found-ink">
            Once the rightful owner has picked up the item, confirm handover below.
          </p>
          {resolveState.error && (
            <Alert variant="error" title="Could not resolve report">
              {resolveState.error}
            </Alert>
          )}
          <form action={resolveAction}>
            <input type="hidden" name="report_id" value={reportId} />
            <Button
              type="submit"
              variant="found"
              size="sm"
              loading={isResolving}
            >
              {isResolving ? "Confirming..." : "Mark as handed over"}
            </Button>
          </form>
        </div>
      )}

      {reportStatus === "resolved" && (
        <Alert variant="success" title="Handover confirmed">
          This report has been marked as handed over and resolved.
        </Alert>
      )}

      {claims.length === 0 ? (
        <p className="text-sm text-muted">
          No ownership claims have been submitted for this report yet.
        </p>
      ) : (
        <div className="space-y-3">
          {claims.map((claim) => (
            <ClaimReviewRow key={claim.claimId} claim={claim} />
          ))}
        </div>
      )}
    </Card>
  );
}
