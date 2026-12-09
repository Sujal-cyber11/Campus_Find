import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface CardProps {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}

export function Card({ children, className, interactive = false }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border-subtle bg-surface shadow-card",
        interactive && "transition-shadow hover:shadow-card-hover",
        className,
      )}
    >
      {children}
    </div>
  );
}
