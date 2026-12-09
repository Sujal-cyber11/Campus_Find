import Link from "next/link";
import { Suspense } from "react";
import { HeaderAuth, HeaderAuthFallback } from "@/components/layout/header-auth";
import type { NavItem } from "@/components/layout/mobile-nav";
import { Container } from "@/components/ui/container";
import { LogoIcon } from "@/components/ui/icons";

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { label: "Home", href: "/" },
  { label: "Lost Items", href: "/browse?type=lost" },
  { label: "Found Items", href: "/browse?type=found" },
  { label: "Report", href: "/reports/new" },
  { label: "How it works", href: "/#how-it-works" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur">
      <Container className="relative flex min-h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-1 font-bold tracking-tight text-navy"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-inverse">
            <LogoIcon className="h-5 w-5" />
          </span>
          <span className="text-lg">CampusFind</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-ink transition-colors hover:bg-subtle"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <Suspense fallback={<HeaderAuthFallback navItems={NAV_ITEMS} />}>
          <HeaderAuth navItems={NAV_ITEMS} />
        </Suspense>
      </Container>
    </header>
  );
}
