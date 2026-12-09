"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  dismissFlagAction,
  removeFlaggedReportAction,
  runExpiryAction,
  setAccountStatusAction,
  type AdminActionState,
} from "@/lib/admin/actions";
import type {
  AdminOpenFlagItem,
  AdminUserItem,
} from "@/lib/admin/queries";
import { formatDateLabel } from "@/lib/utils";

const INITIAL_STATE: AdminActionState = {};

export function RunExpiryButton() {
  const [state, formAction, isPending] = useActionState(
    runExpiryAction,
    INITIAL_STATE,
  );

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <form action={formAction}>
        <Button type="submit" variant="secondary" size="sm" loading={isPending}>
          {isPending ? "Running expiry..." : "Run expiry"}
        </Button>
      </form>
      {state.message && (
        <p role="status" className="text-xs font-medium text-found-ink">
          {state.message}
        </p>
      )}
      {state.error && (
        <p role="alert" className="text-xs font-medium text-danger-ink">
          {state.error}
        </p>
      )}
    </div>
  );
}

export function AdminFlagRow({ flag }: { flag: AdminOpenFlagItem }) {
  const [dismissState, dismissAction, isDismissing] = useActionState(
    dismissFlagAction,
    INITIAL_STATE,
  );
  const [removeState, removeAction, isRemoving] = useActionState(
    removeFlaggedReportAction,
    INITIAL_STATE,
  );

  const busy = isDismissing || isRemoving;
  const feedbackError = dismissState.error ?? removeState.error;
  const feedbackOk = dismissState.message ?? removeState.message;

  return (
    <div className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="pending">{flag.reason}</Badge>
            <Badge variant="neutral">Report: {flag.reportStatus}</Badge>
            <span className="text-xs text-muted">
              Flagged {formatDateLabel(flag.createdAt)}
            </span>
          </div>
          <Link
            href={`/reports/${flag.reportId}`}
            className="block truncate text-sm font-semibold text-navy hover:underline"
          >
            {flag.reportTitle}
          </Link>
          {flag.details && (
            <p className="whitespace-pre-line text-sm text-ink">{flag.details}</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <form action={dismissAction}>
            <input type="hidden" name="flag_id" value={flag.id} />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              loading={isDismissing}
              disabled={busy}
            >
              Dismiss
            </Button>
          </form>

          <form action={removeAction}>
            <input type="hidden" name="flag_id" value={flag.id} />
            <input type="hidden" name="report_id" value={flag.reportId} />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={isRemoving}
              disabled={busy}
            >
              Remove report
            </Button>
          </form>
        </div>
      </div>

      {feedbackError && (
        <Alert variant="error" title="Action failed">
          {feedbackError}
        </Alert>
      )}
      {feedbackOk && (
        <Alert variant="success" title="Updated">
          {feedbackOk}
        </Alert>
      )}
    </div>
  );
}

export function AdminUserRow({ user }: { user: AdminUserItem }) {
  const [state, formAction, isPending] = useActionState(
    setAccountStatusAction,
    INITIAL_STATE,
  );

  const nextStatus =
    user.accountStatus === "active" ? "suspended" : "active";

  return (
    <div className="space-y-2 p-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-bold text-ink">
              {user.displayName}
            </span>
            <Badge variant={user.role === "admin" ? "matched" : "neutral"}>
              {user.role}
            </Badge>
            <Badge
              variant={
                user.accountStatus === "active" ? "active" : "rejected"
              }
            >
              {user.accountStatus}
            </Badge>
          </div>
          <p className="text-xs text-muted">
            Joined {formatDateLabel(user.createdAt)}
          </p>
        </div>

        <div className="shrink-0">
          {user.isSelf ? (
            <span className="text-xs font-medium text-muted">
              Current admin session
            </span>
          ) : (
            <form action={formAction}>
              <input type="hidden" name="user_id" value={user.id} />
              <input type="hidden" name="account_status" value={nextStatus} />
              <Button
                type="submit"
                variant={user.accountStatus === "active" ? "secondary" : "found"}
                size="sm"
                loading={isPending}
              >
                {user.accountStatus === "active" ? "Suspend" : "Activate"}
              </Button>
            </form>
          )}
        </div>
      </div>

      {state.error && (
        <p role="alert" className="text-xs font-medium text-danger-ink">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="text-xs font-medium text-found-ink">
          {state.message}
        </p>
      )}
    </div>
  );
}

export function AdminFlagList({
  openFlags,
}: {
  openFlags: ReadonlyArray<AdminOpenFlagItem>;
}) {
  if (openFlags.length === 0) {
    return (
      <EmptyState
        title="No open flags"
        description="Community flags awaiting moderator review will appear here."
      />
    );
  }

  return (
    <Card className="divide-y divide-border-subtle">
      {openFlags.map((flag) => (
        <AdminFlagRow key={flag.id} flag={flag} />
      ))}
    </Card>
  );
}

export function AdminUserList({
  users,
}: {
  users: ReadonlyArray<AdminUserItem>;
}) {
  if (users.length === 0) {
    return (
      <EmptyState
        title="No users found"
        description="Registered student profiles will appear here."
      />
    );
  }

  return (
    <Card className="divide-y divide-border-subtle">
      {users.map((user) => (
        <AdminUserRow key={user.id} user={user} />
      ))}
    </Card>
  );
}
