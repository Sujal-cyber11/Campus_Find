import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { logoutAction } from "@/lib/auth/actions";
import { requireActiveUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Manage your CampusFind account, reports, and ownership claims.",
};

async function DashboardContent() {
  const user = await requireActiveUser();

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">{user.displayName}</h1>
            <Badge variant={user.role === "admin" ? "matched" : "neutral"}>
              {user.role === "admin" ? "Admin" : "Student"}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            Your account is active. Reports, claims, and match alerts will appear here as those
            features are added.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.role === "admin" && (
            <Button href="/admin" variant="secondary" size="sm">
              Admin Console
            </Button>
          )}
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

      <EmptyState
        title="No reports or claims yet"
        description="Reporting, browse, claims, and matching are implemented in the next steps."
        actionLabel="Back to Homepage"
        actionHref="/"
      />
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
            </div>
          }
        >
          <DashboardContent />
        </Suspense>
      </Container>
    </section>
  );
}
