import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "lost"
  | "found"
  | "active"
  | "matched"
  | "claim_pending"
  | "resolved"
  | "expired"
  | "rejected"
  | "pending"
  | "neutral";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  lost: "border-lost-border bg-lost-soft text-lost-ink",
  found: "border-found-border bg-found-soft text-found-ink",
  active: "border-found-border bg-found-soft text-found-ink",
  matched: "border-lost-border bg-lost-soft text-lost-ink",
  claim_pending: "border-warning-border bg-warning-soft text-warning-ink",
  resolved: "border-border-subtle bg-subtle text-ink",
  expired: "border-border-subtle bg-subtle text-muted",
  rejected: "border-danger-border bg-danger-soft text-danger-ink",
  pending: "border-warning-border bg-warning-soft text-warning-ink",
  neutral: "border-border-subtle bg-subtle text-muted",
};

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

export function Badge({ variant = "neutral", children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
