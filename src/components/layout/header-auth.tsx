import { connection } from "next/server";
import { MobileNav, type HeaderUserSummary, type NavItem } from "@/components/layout/mobile-nav";
import { Button } from "@/components/ui/button";
import { MenuIcon } from "@/components/ui/icons";
import { logoutAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";

interface HeaderAuthProps {
  navItems: ReadonlyArray<NavItem>;
}

export async function HeaderAuth({ navItems }: HeaderAuthProps) {
  await connection();
  const user = await getCurrentUser();
  const userSummary: HeaderUserSummary | null = user ? { displayName: user.displayName } : null;

  return (
    <>
      <div className="hidden items-center gap-2 md:flex">
        {user ? (
          <>
            <span className="max-w-36 truncate px-2 text-sm font-semibold text-ink">
              {user.displayName}
            </span>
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
