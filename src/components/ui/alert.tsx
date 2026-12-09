import type { ReactNode } from "react";
import { AlertCircleIcon, CheckCircleIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export type AlertVariant = "info" | "warning" | "error" | "success";

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  info: "border-lost-border bg-lost-soft text-lost-ink",
  warning: "border-warning-border bg-warning-soft text-warning-ink",
  error: "border-danger-border bg-danger-soft text-danger-ink",
  success: "border-found-border bg-found-soft text-found-ink",
};

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

export function Alert({ variant = "info", title, children, className }: AlertProps) {
  const role = variant === "error" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-sm",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {variant === "success" ? (
          <CheckCircleIcon className="h-5 w-5" />
        ) : variant === "info" ? (
          <ShieldCheckIcon className="h-5 w-5" />
        ) : (
          <AlertCircleIcon className="h-5 w-5" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={cn(title && "mt-1")}>{children}</div>
      </div>
    </div>
  );
}
