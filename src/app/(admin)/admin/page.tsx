import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AdminFlagList,
  AdminUserList,
  RunExpiryButton,
} from "@/components/admin/admin-console";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminOverview } from "@/lib/admin/queries";

export const metadata: Metadata = {
  title: "Admin Console",
  description: "Moderation and administration tools for CampusFind.",
};

async function AdminContent() {
  const overview = await getAdminOverview();

  const metrics = [
    { label: "Total reports", value: overview.counts.totalReports },
    { label: "Active reports", value: overview.counts.activeReports },
    { label: "Pending reports", value: overview.counts.pendingReports },
    { label: "Open flags", value: overview.counts.openFlags },
    { label: "Pending claims", value: overview.counts.pendingClaims },
  ];

  return (
    <div className="space-y-8">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Admin Console
            </h1>
            <Badge variant="matched">Admin</Badge>
          </div>
          <p className="text-sm text-muted">
            Verified database admin session for{" "}
            <span className="font-semibold text-ink">
              {overview.adminDisplayName}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-3">
          <RunExpiryButton />
          <Button href="/dashboard" variant="secondary" size="sm">
            Back to Dashboard
          </Button>
        </div>
      </Card>

      {overview.error && (
        <Alert variant="error" title="Admin metrics warning">
          {overview.error}
        </Alert>
      )}

      <section aria-labelledby="admin-counts-heading" className="space-y-3">
        <h2
          id="admin-counts-heading"
          className="text-lg font-bold tracking-tight text-navy"
        >
          Platform overview
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {metrics.map((metric) => (
            <Card key={metric.label} className="p-4">
              <p className="text-xs font-medium text-muted">{metric.label}</p>
              <p className="mt-1 text-2xl font-bold text-ink">{metric.value}</p>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="admin-flags-heading" className="space-y-3">
        <h2
          id="admin-flags-heading"
          className="text-lg font-bold tracking-tight text-navy"
        >
          Open flags
        </h2>
        <AdminFlagList openFlags={overview.openFlags} />
      </section>

      <section aria-labelledby="admin-users-heading" className="space-y-3">
        <h2
          id="admin-users-heading"
          className="text-lg font-bold tracking-tight text-navy"
        >
          Recent users
        </h2>
        <AdminUserList users={overview.recentUsers} />
      </section>
    </div>
  );
}

export default function AdminPage() {
  return (
    <section className="py-10 sm:py-14">
      <Container>
        <Suspense
          fallback={
            <div className="space-y-6">
              <Skeleton className="h-28 w-full" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          }
        >
          <AdminContent />
        </Suspense>
      </Container>
    </section>
  );
}
