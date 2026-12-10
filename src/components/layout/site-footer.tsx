import Link from "next/link";
import { Container } from "@/components/ui/container";
import { LogoIcon } from "@/components/ui/icons";

export const PROJECT_DISCLAIMER =
  "CampusFind is an independent student project. It is not operated, endorsed or officially supported by ADGIPS.";

export const CONTACT_EMAIL = "sujalrastogi11@gmail.com";

const FOOTER_LINKS = [
  { label: "Lost Items", href: "/browse?type=lost" },
  { label: "Found Items", href: "/browse?type=found" },
  { label: "Report an Item", href: "/reports/new" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Login", href: "/login" },
  { label: "Sign up", href: "/signup" },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-border-subtle bg-surface py-10">
      <Container>
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 font-bold text-navy"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy text-inverse">
                <LogoIcon className="h-4 w-4" />
              </span>
              <span>CampusFind</span>
            </Link>
            <p className="max-w-xl text-xs leading-relaxed text-muted">{PROJECT_DISCLAIMER}</p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-4 gap-y-1">
            {FOOTER_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </Container>
    </footer>
  );
}
