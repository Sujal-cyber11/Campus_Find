import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireActiveUser } from "@/lib/auth/session";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notifications/actions";
import { getUserNotifications } from "@/lib/notifications/queries";
import { cn, formatDateLabel } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Notifications",
  description: "View CampusFind match and claim notifications.",
};

async function NotificationsContent() {
  const user = await requireActiveUser();
  const { items, error } = await getUserNotifications();
  const unreadCount = items.filter((item) => !item.isRead).length;

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-muted">
            Signed in as{" "}
            <span className="font-semibold text-ink">{user.displayName}</span>
            {unreadCount > 0
              ? ` · ${unreadCount} unread`
              : " · All caught up"}
          </p>
        </div>

        {unreadCount > 0 && (
          <form action={markAllNotificationsReadAction}>
            <Button type="submit" variant="secondary" size="sm">
              Mark all as read
            </Button>
          </form>
        )}
      </Card>

      {error && (
        <Alert variant="error" title="Could not load notifications">
          {error}
        </Alert>
      )}

      {!error && items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="In-app alerts for potential matches and claim updates will appear here."
          actionLabel="Go to Dashboard"
          actionHref="/dashboard"
        />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card
                className={cn(
                  "flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between",
                  !item.isRead && "border-lost-border bg-lost-soft/40",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={item.isRead ? "neutral" : "lost"}>
                      {item.isRead ? "Read" : "Unread"}
                    </Badge>
                    <span className="text-xs text-muted">
                      {formatDateLabel(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-ink">{item.title}</p>
                  <p className="text-sm text-muted">{item.body}</p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    href={item.linkPath}
                    className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-3.5 text-sm font-semibold text-navy transition-colors hover:bg-subtle"
                  >
                    View
                  </Link>
                  {!item.isRead && (
                    <form action={markNotificationReadAction}>
                      <input
                        type="hidden"
                        name="notificationId"
                        value={item.id}
                      />
                      <Button type="submit" variant="ghost" size="sm">
                        Mark as read
                      </Button>
                    </form>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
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
