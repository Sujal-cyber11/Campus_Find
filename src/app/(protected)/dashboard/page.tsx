import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { logoutAction } from "@/lib/auth/actions";
import { requireActiveUser } from "@/lib/auth/session";
import { getUserDashboardClaims, type ClaimStatus } from "@/lib/claims/queries";
import { getStatusLabel } from "@/lib/reports/constants";
import { getUserDashboardReports } from "@/lib/reports/queries";
import { formatDateLabel } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "View your submitted reports and ownership claims on CampusFind.",
};

function getClaimBadgeVariant(status: ClaimStatus): BadgeVariant {
  switch (status) {
    case "accepted":
      return "active";
    case "rejected":
      return "rejected";
    case "withdrawn":
      return "neutral";
    case "pending":
      return "pending";
  }
}

function getClaimStatusLabel(status: ClaimStatus): string {
  switch (status) {
    case "accepted":
      return "Accepted";
    case "rejected":
      return "Not accepted";
    case "withdrawn":
      return "Withdrawn";
    case "pending":
      return "Pending";
  }
}

async function DashboardContent() {
  const user = await requireActiveUser();
  const [reportsResult, claimsResult] = await Promise.all([
    getUserDashboardReports(),
    getUserDashboardClaims(),
  ]);

  return (
    <div className="space-y-8">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {user.displayName}
            </h1>
            <Badge variant={user.role === "admin" ? "matched" : "neutral"}>
              {user.role === "admin" ? "Admin" : "Student"}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            Track your lost and found listings and review the status of claims
            you have submitted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.role === "admin" && (
            <Button href="/admin" variant="secondary" size="sm">
              Admin Console
            </Button>
          )}
          <Button href="/reports/new" variant="secondary" size="sm">
            New Report
          </Button>
          <Button href="/notifications" variant="secondary" size="sm">
            Notifications
          </Button>
          <form action={logoutAction}>
            <Button type="submit" variant="primary" size="sm">
              Logout
            </Button>
          </form>
        </div>
      </Card>

      <section aria-labelledby="my-reports-heading" className="space-y-4">
        <h2
          id="my-reports-heading"
          className="text-xl font-bold tracking-tight text-navy"
        >
          My reports
        </h2>

        {reportsResult.error && (
          <Alert variant="error" title="Could not load reports">
            {reportsResult.error}
          </Alert>
        )}

        {!reportsResult.error && reportsResult.items.length === 0 ? (
          <EmptyState
            title="No reports submitted yet"
            description="Report a lost or found item on campus to start tracking potential matches."
            actionLabel="Report an item"
            actionHref="/reports/new"
          />
        ) : (
          !reportsResult.error && (
            <Card className="divide-y divide-border-subtle">
              {reportsResult.items.map((report) => (
                <div
                  key={report.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={report.type}>
                        {report.type === "lost" ? "Lost" : "Found"}
                      </Badge>
                      <Badge variant={report.status}>
                        {getStatusLabel(report.status)}
                      </Badge>
                      <span className="text-xs text-muted">
                        {formatDateLabel(report.createdAt)}
                      </span>
                    </div>
                    <Link
                      href={`/reports/${report.id}`}
                      className="block truncate text-sm font-semibold text-navy hover:underline"
                    >
                      {report.title}
                    </Link>
                  </div>

                  <Button
                    href={`/reports/${report.id}`}
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                  >
                    View report
                  </Button>
                </div>
              ))}
            </Card>
          )
        )}
      </section>

      <section aria-labelledby="my-claims-heading" className="space-y-4">
        <h2
          id="my-claims-heading"
          className="text-xl font-bold tracking-tight text-navy"
        >
          My claims
        </h2>

        {claimsResult.error && (
          <Alert variant="error" title="Could not load claims">
            {claimsResult.error}
          </Alert>
        )}

        {!claimsResult.error && claimsResult.items.length === 0 ? (
          <EmptyState
            title="No claims submitted yet"
            description="When you claim a found item on CampusFind, its review status will appear here."
            actionLabel="Browse Found Items"
            actionHref="/browse?type=found"
          />
        ) : (
          !claimsResult.error && (
            <Card className="divide-y divide-border-subtle">
              {claimsResult.items.map((claim) => (
                <div
                  key={claim.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={getClaimBadgeVariant(claim.status)}>
                        {getClaimStatusLabel(claim.status)}
                      </Badge>
                      <span className="text-xs text-muted">
                        {formatDateLabel(claim.createdAt)}
                      </span>
                    </div>
                    <Link
                      href={`/reports/${claim.reportId}`}
                      className="block truncate text-sm font-semibold text-navy hover:underline"
                    >
                      {claim.reportTitle}
                    </Link>
                  </div>

                  <Button
                    href={`/reports/${claim.reportId}`}
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                  >
                    View item
                  </Button>
                </div>
              ))}
            </Card>
          )
        )}
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <section className="py-10 sm:py-14">
      <Container>
        <Suspense
          fallback={
            <div className="space-y-6">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          }
        >
          <DashboardContent />
        </Suspense>
      </Container>
    </section>
  );
}
