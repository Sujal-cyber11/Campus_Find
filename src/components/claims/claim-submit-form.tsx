"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  submitClaimAction,
  type ClaimActionState,
} from "@/lib/claims/actions";

interface ClaimSubmitFormProps {
  reportId: string;
}

const INITIAL_STATE: ClaimActionState = {};

export function ClaimSubmitForm({ reportId }: ClaimSubmitFormProps) {
  const [state, formAction, isPending] = useActionState(
    submitClaimAction,
    INITIAL_STATE,
  );
  const [evidenceText, setEvidenceText] = useState("");

  const evidenceError = state.fieldErrors?.evidence_text?.[0];
  const hintId = "claim-evidence-hint";
  const errorId = "claim-evidence-error";

  if (state.ok && state.message) {
    return (
      <Card className="p-5">
        <Alert variant="success" title="Claim submitted">
          {state.message}
        </Alert>
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-navy">This is mine</h2>
        <p className="mt-1 text-xs text-muted">
          Submit private proof so the finder can verify ownership.
        </p>
      </div>

      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="report_id" value={reportId} />

        {state.error && (
          <Alert variant="error" title="Could not submit claim">
            {state.error}
          </Alert>
        )}

        <Field
          label="Private ownership evidence"
          htmlFor="claim-evidence"
          hint="Describe something only the owner would know: a scratch, a sticker, contents. This is private and only the finder can read it."
          error={evidenceError}
          required
        >
          <Textarea
            id="claim-evidence"
            name="evidence_text"
            rows={4}
            minLength={15}
            maxLength={1000}
            required
            value={evidenceText}
            onChange={(e) => setEvidenceText(e.target.value)}
            placeholder="Describe hidden marks, sticker placement, lock-screen details, or exact contents."
            aria-invalid={evidenceError ? true : undefined}
            aria-describedby={evidenceError ? `${hintId} ${errorId}` : hintId}
          />
        </Field>

        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={isPending}
          className="w-full"
        >
          {isPending ? "Submitting claim..." : "Submit ownership claim"}
        </Button>
      </form>
    </Card>
  );
}
