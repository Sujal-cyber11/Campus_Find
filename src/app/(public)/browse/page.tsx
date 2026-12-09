import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemCard } from "@/components/items/item-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { SearchIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CATEGORIES,
  getCategoryLabel,
  getLocationLabel,
  LOCATIONS,
  type ReportType,
} from "@/lib/reports/constants";
import { listPublicReports } from "@/lib/reports/queries";
import { parseBrowseParams, type BrowseParams } from "@/lib/reports/validation";
import { cn, formatDateLabel } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Browse Reports",
  description:
    "Search and filter active lost and found campus reports at ADGIPS by keyword, category, location, and date.",
};

interface BrowsePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function buildBrowseHref(params: BrowseParams, overrides: Partial<BrowseParams>): string {
  const merged: BrowseParams = { ...params, ...overrides };
  const qs = new URLSearchParams();
  qs.set("type", merged.type);
  if (merged.q) qs.set("q", merged.q);
  if (merged.category) qs.set("category", merged.category);
  if (merged.location) qs.set("location", merged.location);
  if (merged.from) qs.set("from", merged.from);
  if (merged.page > 1) qs.set("page", String(merged.page));
  return `/browse?${qs.toString()}`;
}

export function BrowseSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <Skeleton className="h-11 w-32" />
        <Skeleton className="h-11 w-32" />
      </div>
      <Skeleton className="h-36 w-full" />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="overflow-hidden">
            <Skeleton className="aspect-[16/10] w-full rounded-none" />
            <div className="space-y-2.5 p-4">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

async function BrowseContent({ searchParams }: BrowsePageProps) {
  const rawParams = await searchParams;
  const params = parseBrowseParams(rawParams);
  const { items, hasNextPage, error } = await listPublicReports(params);

  const toggleType = (targetType: ReportType) =>
    buildBrowseHref(params, { type: targetType, page: 1 });

  const hasActiveFilters = Boolean(params.q || params.category || params.location || params.from);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Report type filter"
          className="inline-flex w-full rounded-xl border border-border-subtle bg-surface p-1 shadow-card sm:w-auto"
        >
          <Button
            href={toggleType("found")}
            variant={params.type === "found" ? "found" : "ghost"}
            size="sm"
            className={cn("flex-1 sm:flex-initial", params.type !== "found" && "text-muted")}
          >
            Found Items
          </Button>
          <Button
            href={toggleType("lost")}
            variant={params.type === "lost" ? "lost" : "ghost"}
            size="sm"
            className={cn("flex-1 sm:flex-initial", params.type !== "lost" && "text-muted")}
          >
            Lost Items
          </Button>
        </div>

        <Button
          href={`/reports/new?type=${params.type}`}
          variant={params.type === "lost" ? "lost" : "found"}
          size="sm"
        >
          {params.type === "lost" ? "Report Lost Item" : "Report Found Item"}
        </Button>
      </div>

      {/* Plain GET filter form: works cleanly with or without JavaScript */}
      <Card className="p-4 sm:p-5">
        <form action="/browse" method="GET" role="search" className="space-y-4">
          <input type="hidden" name="type" value={params.type} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Keyword" htmlFor="browse-q">
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                >
                  <SearchIcon className="h-4 w-4" />
                </span>
                <Input
                  id="browse-q"
                  name="q"
                  type="search"
                  defaultValue={params.q ?? ""}
                  maxLength={100}
                  placeholder="Title or description..."
                  className="pl-10"
                />
              </div>
            </Field>

            <Field label="Category" htmlFor="browse-category">
              <Select
                id="browse-category"
                name="category"
                defaultValue={params.category ?? ""}
              >
                <option value="">All categories</option>
                {CATEGORIES.map((category) => (
                  <option key={category.code} value={category.code}>
                    {category.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Location" htmlFor="browse-location">
              <Select
                id="browse-location"
                name="location"
                defaultValue={params.location ?? ""}
              >
                <option value="">All locations</option>
                {LOCATIONS.map((location) => (
                  <option key={location.code} value={location.code}>
                    {location.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="From date" htmlFor="browse-from">
              <Input
                id="browse-from"
                name="from"
                type="date"
                defaultValue={params.from ?? ""}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {hasActiveFilters && (
              <Button href={`/browse?type=${params.type}`} variant="secondary" size="sm">
                Clear
              </Button>
            )}
            <Button type="submit" variant="primary" size="sm">
              Apply
            </Button>
          </div>
        </form>
      </Card>

      {error ? (
        <Alert variant="error" title="Could not load listings">
          {error}
        </Alert>
      ) : items.length === 0 ? (
        <EmptyState
          title={`No ${params.type} reports match your search`}
          description={
            hasActiveFilters
              ? "Try clearing or broadening your filters, or post a new report."
              : `No active ${params.type} reports have been posted yet.`
          }
          actionLabel={params.type === "lost" ? "Report a lost item" : "Report a found item"}
          actionHref={`/reports/new?type=${params.type}`}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const locationBase = getLocationLabel(item.locationCode);
              const locationDisplay =
                item.locationDetail && item.locationCode === "other"
                  ? `${locationBase}: ${item.locationDetail}`
                  : locationBase;

              return (
                <ItemCard
                  key={item.id}
                  type={item.type}
                  title={item.title}
                  category={getCategoryLabel(item.category)}
                  location={locationDisplay}
                  dateLabel={formatDateLabel(item.incidentDate)}
                  imageUrl={item.photoUrl}
                  hasPrivatePhoto={item.hasPrivatePhoto}
                  href={`/reports/${item.id}`}
                />
              );
            })}
          </div>

          {(params.page > 1 || hasNextPage) && (
            <nav
              aria-label="Browse pagination"
              className="flex items-center justify-between border-t border-border-subtle pt-4"
            >
              <div>
                {params.page > 1 ? (
                  <Button
                    href={buildBrowseHref(params, { page: params.page - 1 })}
                    variant="secondary"
                    size="sm"
                  >
                    Previous
                  </Button>
                ) : (
                  <span className="inline-flex min-h-11 items-center px-3 text-sm text-muted">
                    Page {params.page}
                  </span>
                )}
              </div>

              <span className="text-sm font-medium text-muted">Page {params.page}</span>

              <div>
                {hasNextPage && (
                  <Button
                    href={buildBrowseHref(params, { page: params.page + 1 })}
                    variant="secondary"
                    size="sm"
                  >
                    Next
                  </Button>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export default function BrowsePage({ searchParams }: BrowsePageProps) {
  return (
    <section className="py-8 sm:py-12">
      <Container className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Browse Campus Reports
          </h1>
          <p className="mt-1.5 text-sm text-muted sm:text-base">
            Filter active lost and found items reported across the ADGIPS campus over the last 60
            days.
          </p>
        </div>

        <Suspense fallback={<BrowseSkeleton />}>
          <BrowseContent searchParams={searchParams} />
        </Suspense>
      </Container>
    </section>
  );
}
