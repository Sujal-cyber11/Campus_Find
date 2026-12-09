import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FoundReportForm } from "@/components/reports/found-report-form";
import { LostReportForm } from "@/components/reports/lost-report-form";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";
import { requireActiveUser } from "@/lib/auth/session";
import { MAX_INCIDENT_AGE_DAYS } from "@/lib/reports/validation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Report an Item",
  description: "Report a lost or found item on the ADGIPS campus.",
};

interface NewReportPageProps {
  searchParams: Promise<{ type?: string | string[] }>;
}

function getDateBounds(): { todayIso: string; minDateIso: string } {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const minUtc = new Date(
    todayUtc.getTime() - MAX_INCIDENT_AGE_DAYS * 86_400_000,
  );
  return {
    todayIso: todayUtc.toISOString().slice(0, 10),
    minDateIso: minUtc.toISOString().slice(0, 10),
  };
}

async function NewReportContent({ searchParams }: NewReportPageProps) {
  await requireActiveUser();

  const resolvedParams = await searchParams;
  const rawType = Array.isArray(resolvedParams.type)
    ? resolvedParams.type[0]
    : resolvedParams.type;
  const activeType = rawType === "found" ? "found" : "lost";
  const { todayIso, minDateIso } = getDateBounds();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
          {activeType === "found"
            ? "Report a found item"
            : "Report a lost item"}
        </h1>
        <p className="text-sm text-muted sm:text-base">
          {activeType === "found"
            ? "Share clear public details and a photo so the owner can recognize it. Keep private verification clues hidden."
            : "Describe what you lost and where you last saw it so campus finders can match it safely."}
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Report type"
        className="inline-flex w-full rounded-xl border border-border bg-surface p-1 shadow-xs sm:w-auto"
      >
        <Link
          href="/reports/new?type=lost"
          role="tab"
          aria-selected={activeType === "lost"}
          className={cn(
            "flex min-h-11 flex-1 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-initial",
            activeType === "lost"
              ? "bg-lost text-inverse shadow-xs"
              : "text-muted hover:bg-subtle hover:text-ink",
          )}
        >
          I Lost Something
        </Link>
        <Link
          href="/reports/new?type=found"
          role="tab"
          aria-selected={activeType === "found"}
          className={cn(
            "flex min-h-11 flex-1 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-initial",
            activeType === "found"
              ? "bg-found text-inverse shadow-xs"
              : "text-muted hover:bg-subtle hover:text-ink",
          )}
        >
          I Found Something
        </Link>
      </div>

      {activeType === "found" ? (
        <FoundReportForm todayIso={todayIso} minDateIso={minDateIso} />
      ) : (
        <LostReportForm todayIso={todayIso} minDateIso={minDateIso} />
      )}
    </div>
  );
}

function NewReportSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 w-72" />
      <Skeleton className="h-[540px] w-full rounded-xl" />
    </div>
  );
}

export default function NewReportPage(props: NewReportPageProps) {
  return (
    <section className="py-8 sm:py-12">
      <Container className="max-w-3xl">
        <Suspense fallback={<NewReportSkeleton />}>
          <NewReportContent searchParams={props.searchParams} />
        </Suspense>
      </Container>
    </section>
  );
}
