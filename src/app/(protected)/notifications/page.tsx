import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireActiveUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Notifications",
  description: "View CampusFind match and claim notifications.",
};

async function NotificationsContent() {
  const user = await requireActiveUser();

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h1 className="text-2xl font-bold tracking-tight text-ink">Notifications</h1>
        <p className="mt-1 text-sm text-muted">
          Signed in as <span className="font-semibold text-ink">{user.displayName}</span>.
        </p>
      </Card>

      <EmptyState
        title="No notifications yet"
        description="In-app alerts for potential matches and claim updates will appear here once matching and claims are enabled."
        actionLabel="Go to Dashboard"
        actionHref="/dashboard"
      />
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <section className="py-10 sm:py-14">
      <Container>
        <Suspense
          fallback={
            <div className="space-y-6">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          }
        >
          <NotificationsContent />
        </Suspense>
      </Container>
    </section>
  );
}
