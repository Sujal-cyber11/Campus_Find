import { Suspense } from "react";
import { ItemCard } from "@/components/items/item-card";
import { PROJECT_DISCLAIMER } from "@/components/layout/site-footer";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CheckCircleIcon,
  ClipboardListIcon,
  HandshakeIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCategoryLabel,
  getLocationLabel,
  type ReportType,
} from "@/lib/reports/constants";
import { getRecentReports } from "@/lib/reports/queries";
import { formatDateLabel } from "@/lib/utils";

const HOW_IT_WORKS_STEPS = [
  {
    step: "1",
    title: "Report",
    description:
      "Post what you lost or found with campus location, date, and optional photo in under a minute.",
    icon: ClipboardListIcon,
  },
  {
    step: "2",
    title: "Match",
    description:
      "CampusFind compares category, description, location, and date to surface likely lost-and-found matches.",
    icon: SparklesIcon,
  },
  {
    step: "3",
    title: "Verify",
    description:
      "Owners submit private identifying details that only the finder reviews—no public contact info is shared.",
    icon: CheckCircleIcon,
  },
  {
    step: "4",
    title: "Hand over",
    description:
      "Once a claim is accepted, the finder's handover note is revealed so the item can be collected safely.",
    icon: HandshakeIcon,
  },
] as const;

const SAFETY_PILLARS = [
  {
    title: "Private claim evidence",
    description:
      "Distinguishing marks and ownership proof submitted in a claim are visible only to the claimant, the item's finder, and admins.",
  },
  {
    title: "Zero public contact details",
    description:
      "Phone numbers, emails, and student details are never published on listings. Handover instructions unlock only after claim acceptance.",
  },
  {
    title: "ID & wallet photos stay private",
    description:
      "Photos uploaded for ID cards and wallets/cards are stored in a private bucket with a generic placeholder shown to the public.",
  },
] as const;

function ReportsGridSkeleton() {
  return (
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
  );
}

async function RecentReportsGrid({ type }: { type: ReportType }) {
  const { items, error } = await getRecentReports(type, 6);

  if (error) {
    return (
      <Alert variant="error" title="Could not load recent reports">
        {error}
      </Alert>
    );
  }

  if (items.length === 0) {
    return type === "found" ? (
      <EmptyState
        title="No found items reported yet"
        description="Found something around campus? Post a report so its owner can verify and claim it."
        actionLabel="Report a found item"
        actionHref="/reports/new?type=found"
      />
    ) : (
      <EmptyState
        title="No lost items reported yet"
        description="Misplaced something on campus? File a quick report to alert others and check matches."
        actionLabel="Report a lost item"
        actionHref="/reports/new?type=lost"
      />
    );
  }

  return (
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
  );
}

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Sections 2-5: Campus identification, Hero, Search GET form, Primary CTAs */}
      <section className="border-b border-border-subtle bg-surface py-12 sm:py-16 lg:py-20">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="neutral" className="mb-4 px-3 py-1 text-xs text-navy">
              Built for ADGIPS students
            </Badge>

            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
              Lost something? Found something? Let&apos;s reunite it with its owner.
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              Browse campus reports without signing in, or post a report to let matching and
              private verification help return belongings safely.
            </p>

            {/* Section 4: Prominent plain GET search form to /browse */}
            <form
              action="/browse"
              method="GET"
              role="search"
              className="mx-auto mt-8 flex max-w-xl flex-col gap-2.5 sm:flex-row"
            >
              <label htmlFor="home-search" className="sr-only">
                Search lost and found items
              </label>
              <div className="relative flex-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                >
                  <SearchIcon className="h-5 w-5" />
                </span>
                <Input
                  id="home-search"
                  name="q"
                  type="search"
                  maxLength={100}
                  placeholder="Search e.g. calculator, bottle, keys, library..."
                  className="pl-11"
                />
              </div>
              <Button type="submit" variant="primary" size="md" className="sm:shrink-0">
                Search items
              </Button>
            </form>

            {/* Section 5: Primary action buttons */}
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                href="/reports/new?type=lost"
                variant="lost"
                size="lg"
                className="w-full sm:w-auto"
              >
                I Lost Something
              </Button>
              <Button
                href="/reports/new?type=found"
                variant="found"
                size="lg"
                className="w-full sm:w-auto"
              >
                I Found Something
              </Button>
            </div>
          </div>
        </Container>
      </section>

      {/* Section 6: Recently found items */}
      <section className="py-12 sm:py-14">
        <Container>
          <SectionHeading
            eyebrow="Latest pickups"
            title="Recently found items"
            description="Items turned in or spotted around campus. Submit private evidence to claim yours."
            actionLabel="Browse all found"
            actionHref="/browse?type=found"
            className="mb-6"
          />

          <Suspense fallback={<ReportsGridSkeleton />}>
            <RecentReportsGrid type="found" />
          </Suspense>
        </Container>
      </section>

      {/* Section 7: Recently lost items */}
      <section className="border-t border-border-subtle bg-surface py-12 sm:py-14">
        <Container>
          <SectionHeading
            eyebrow="Help classmates"
            title="Recently lost items"
            description="Check if you have seen any of these belongings around classrooms, labs, or the canteen."
            actionLabel="Browse all lost"
            actionHref="/browse?type=lost"
            className="mb-6"
          />

          <Suspense fallback={<ReportsGridSkeleton />}>
            <RecentReportsGrid type="lost" />
          </Suspense>
        </Container>
      </section>

      {/* Section 8: How it works */}
      <section id="how-it-works" className="border-t border-border-subtle py-12 sm:py-16">
        <Container>
          <SectionHeading
            eyebrow="Simple workflow"
            title="How it works"
            description="Four straightforward steps from reporting an item to a safe campus handover."
            className="mb-8"
          />

          <ol className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.step}>
                  <Card className="flex h-full flex-col gap-3 p-5">
                    <div className="flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-soft text-navy">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wider text-muted">
                        Step {item.step}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-ink">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-muted">{item.description}</p>
                  </Card>
                </li>
              );
            })}
          </ol>
        </Container>
      </section>

      {/* Section 9: Safety and privacy */}
      <section className="border-t border-border-subtle bg-surface py-12 sm:py-16">
        <Container>
          <SectionHeading
            eyebrow="Privacy by design"
            title="Safety and privacy"
            description="Built to protect student identity while making ownership verification reliable."
            className="mb-8"
          />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {SAFETY_PILLARS.map((pillar) => (
              <Card key={pillar.title} className="flex flex-col gap-2.5 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-found-soft text-found-ink">
                  <ShieldCheckIcon className="h-5 w-5" />
                </span>
                <h3 className="text-base font-bold text-ink">{pillar.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{pillar.description}</p>
              </Card>
            ))}
          </div>

          <Alert variant="info" title="Independent student notice" className="mt-6">
            {PROJECT_DISCLAIMER}
          </Alert>
        </Container>
      </section>
    </div>
  );
}
