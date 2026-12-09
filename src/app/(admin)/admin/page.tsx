import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Admin Console",
  description: "Moderation and administration tools for CampusFind.",
};

async function AdminContent() {
  const admin = await requireAdmin();

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Admin Console</h1>
            <Badge variant="matched">Admin</Badge>
          </div>
          <p className="text-sm text-muted">
            Verified database admin session for{" "}
            <span className="font-semibold text-ink">{admin.displayName}</span>.
          </p>
        </div>

        <Button href="/dashboard" variant="secondary" size="sm">
          Back to Dashboard
        </Button>
      </Card>

      <EmptyState
        title="Moderation tools coming soon"
        description="Flag queues, user status management, and audit log views are built in Step 9."
        actionLabel="Return Home"
        actionHref="/"
      />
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
