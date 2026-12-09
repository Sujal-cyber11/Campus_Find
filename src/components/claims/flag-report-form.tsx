"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { flagReportAction, type ClaimActionState } from "@/lib/claims/actions";
import { FLAG_REASONS } from "@/lib/claims/validation";

interface FlagReportFormProps {
  reportId: string;
  alreadyFlagged: boolean;
}

const INITIAL_STATE: ClaimActionState = {};

export function FlagReportForm({
  reportId,
  alreadyFlagged,
}: FlagReportFormProps) {
  const [state, formAction, isPending] = useActionState(
    flagReportAction,
    INITIAL_STATE,
  );
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");

  const reasonError = state.fieldErrors?.reason?.[0];
  const detailsError = state.fieldErrors?.details?.[0];

  if (alreadyFlagged || (state.ok && state.message)) {
    return (
      <Card className="p-4">
        <p className="text-xs font-medium text-muted">
          {state.message ?? "You have flagged this listing for moderator review."}
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold text-muted hover:text-ink">
          <span>Report a problem</span>
          <span className="text-xs font-normal group-open:hidden">Open</span>
        </summary>

        <form action={formAction} noValidate className="mt-4 space-y-3 border-t border-border-subtle pt-4">
          <input type="hidden" name="report_id" value={reportId} />

          {state.error && (
            <Alert variant="error" title="Could not submit flag">
              {state.error}
            </Alert>
          )}

          <Field
            label="Reason"
            htmlFor="flag-reason"
            error={reasonError}
            required
          >
            <Select
              id="flag-reason"
              name="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? "flag-reason-error" : undefined}
            >
              <option value="">Choose a reason</option>
              {FLAG_REASONS.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Details (optional)"
            htmlFor="flag-details"
            hint="Up to 500 characters."
            error={detailsError}
          >
            <Textarea
              id="flag-details"
              name="details"
              rows={2}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Briefly explain why this listing needs moderator review."
              aria-invalid={detailsError ? true : undefined}
              aria-describedby={
                detailsError
                  ? "flag-details-hint flag-details-error"
                  : "flag-details-hint"
              }
            />
          </Field>

          <Button
            type="submit"
            variant="secondary"
            size="sm"
            loading={isPending}
          >
            {isPending ? "Submitting..." : "Submit flag"}
          </Button>
        </form>
      </details>
    </Card>
  );
}
