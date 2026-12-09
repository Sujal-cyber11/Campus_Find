import Link from "next/link";
import { connection } from "next/server";
import { MobileNav, type HeaderUserSummary, type NavItem } from "@/components/layout/mobile-nav";
import { Button } from "@/components/ui/button";
import { MenuIcon } from "@/components/ui/icons";
import { logoutAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/lib/notifications/queries";

interface HeaderAuthProps {
  navItems: ReadonlyArray<NavItem>;
}

export async function HeaderAuth({ navItems }: HeaderAuthProps) {
  await connection();
  const user = await getCurrentUser();
  const unreadCount = user ? await getUnreadNotificationCount() : 0;
  const userSummary: HeaderUserSummary | null = user
    ? { displayName: user.displayName, unreadCount }
    : null;

  return (
    <>
      <div className="hidden items-center gap-2 md:flex">
        {user ? (
          <>
            <span className="max-w-36 truncate px-2 text-sm font-semibold text-ink">
              {user.displayName}
            </span>
            <Link
              href="/notifications"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              aria-label={
                unreadCount > 0
                  ? `Notifications (${unreadCount} unread)`
                  : "Notifications"
              }
            >
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-navy px-1.5 py-0.5 text-xs font-bold text-inverse">
                  {unreadCount}
                </span>
              )}
            </Link>
            <Button href="/dashboard" variant="secondary" size="sm">
              Dashboard
            </Button>
            <form action={logoutAction}>
              <Button type="submit" variant="ghost" size="sm">
                Logout
              </Button>
            </form>
          </>
        ) : (
          <>
            <Button href="/login" variant="secondary" size="sm">
              Login
            </Button>
            <Button href="/signup" variant="primary" size="sm">
              Sign up
            </Button>
          </>
        )}
      </div>

      <MobileNav items={navItems} user={userSummary} />
    </>
  );
}

export function HeaderAuthFallback() {
  return (
    <>
      <div className="hidden items-center gap-2 md:flex">
        <Button href="/login" variant="secondary" size="sm">
          Login
        </Button>
        <Button href="/signup" variant="primary" size="sm">
          Sign up
        </Button>
      </div>
      <div className="md:hidden">
        <span
          aria-hidden="true"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-surface text-ink"
        >
          <MenuIcon className="h-5 w-5" />
        </span>
      </div>
    </>
  );
}
