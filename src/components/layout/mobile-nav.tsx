"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";
import { logoutAction } from "@/lib/auth/actions";

export interface NavItem {
  label: string;
  href: string;
}

export interface HeaderUserSummary {
  displayName: string;
  unreadCount: number;
}

interface MobileNavProps {
  items: ReadonlyArray<NavItem>;
  user: HeaderUserSummary | null;
}

export function MobileNav({ items, user }: MobileNavProps) {
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const isOpen = openPath === pathname;
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPath(null);
        toggleRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="md:hidden">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
        onClick={() => setOpenPath(isOpen ? null : pathname)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-surface text-ink transition-colors hover:bg-subtle"
      >
        {isOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="absolute inset-x-0 top-full z-40 border-b border-border-subtle bg-surface px-4 pb-5 pt-3 shadow-card-hover"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpenPath(null)}
                className="flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {user ? (
            <div className="mt-3 space-y-2 border-t border-border-subtle pt-3">
              <p className="px-1 text-xs font-medium text-muted">
                Signed in as <span className="font-semibold text-ink">{user.displayName}</span>
              </p>
              <Link
                href="/notifications"
                onClick={() => setOpenPath(null)}
                className="flex min-h-11 items-center justify-between rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
              >
                <span>Notifications</span>
                {user.unreadCount > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-navy px-1.5 py-0.5 text-xs font-bold text-inverse">
                    {user.unreadCount}
                  </span>
                )}
              </Link>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  href="/dashboard"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => setOpenPath(null)}
                >
                  Dashboard
                </Button>
                <form action={logoutAction} className="w-full">
                  <Button type="submit" variant="primary" size="sm" className="w-full">
                    Logout
                  </Button>
                </form>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border-subtle pt-3">
              <Button
                href="/login"
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => setOpenPath(null)}
              >
                Login
              </Button>
              <Button
                href="/signup"
                variant="primary"
                size="sm"
                className="w-full"
                onClick={() => setOpenPath(null)}
              >
                Sign up
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
