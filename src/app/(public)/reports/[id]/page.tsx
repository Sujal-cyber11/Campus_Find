import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClaimStatusCard } from "@/components/claims/claim-status-card";
import { ClaimSubmitForm } from "@/components/claims/claim-submit-form";
import { FlagReportForm } from "@/components/claims/flag-report-form";
import { OwnerClaimsPanel } from "@/components/claims/owner-claims-panel";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import {
  CalendarIcon,
  ImagePlaceholderIcon,
  MapPinIcon,
  ShieldCheckIcon,
  TagIcon,
} from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { getReportViewerContext } from "@/lib/claims/queries";
import {
  canUserFlagReport,
  determineClaimPanelState,
} from "@/lib/claims/visibility";
import {
  getCategoryLabel,
  getHandoverMethodLabel,
  getLocationLabel,
  getStatusLabel,
} from "@/lib/reports/constants";
import {
  getOwnerPrivateDetails,
  getOwnerReportMatches,
  getPublicReport,
} from "@/lib/reports/queries";
import { formatDateLabel } from "@/lib/utils";

interface ReportDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string | string[] }>;
}

function truncateMetaText(input: string, maxLength = 160): string {
  const normalized = input.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export async function generateMetadata({ params }: ReportDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const result = await getPublicReport(id);

  if (result.status !== "ok") {
    return {
      title: "Report Not Found",
      description: "The requested campus lost-and-found report could not be found.",
    };
  }

  return {
    title: truncateMetaText(result.report.title, 80),
    description: truncateMetaText(result.report.description, 160),
  };
}

function ReportDetailSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <Skeleton className="aspect-[16/10] w-full lg:col-span-3" />
      <Skeleton className="h-80 w-full lg:col-span-2" />
    </div>
  );
}

async function ReportDetailContent({
  params,
  searchParams,
}: ReportDetailPageProps) {
  const { id } = await params;
  const resolvedSearchParams = await searchParams;
  const createdParam = Array.isArray(resolvedSearchParams.created)
    ? resolvedSearchParams.created[0]
    : resolvedSearchParams.created;
  const justCreated = createdParam === "1";

  const result = await getPublicReport(id);

  if (result.status === "invalid" || result.status === "not_found") {
    notFound();
  }

  if (result.status === "error") {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Alert variant="error" title="Could not load report">
          {result.message}
        </Alert>
        <Button href="/browse" variant="secondary" size="sm">
          Back to Browse
        </Button>
      </div>
    );
  }

  const { report } = result;
  const [ownerPrivateDetails, ownerMatches, viewerContext] = await Promise.all([
    getOwnerPrivateDetails(report.id),
    getOwnerReportMatches(report.id, report.type),
    getReportViewerContext(report.id),
  ]);
  const claimPanelState = determineClaimPanelState({
    reportType: report.type,
    reportStatus: report.status,
    isSignedIn: viewerContext.isSignedIn,
    isOwner: viewerContext.isOwner,
    hasExistingClaim: viewerContext.ownClaim !== null,
  });
  const showFlagForm = canUserFlagReport({
    isSignedIn: viewerContext.isSignedIn,
    isOwner: viewerContext.isOwner,
  });
  const typeLabel = report.type === "lost" ? "Lost" : "Found";
  const categoryLabel = getCategoryLabel(report.category);
  const locationBase = getLocationLabel(report.locationCode);
  const locationText =
    report.locationDetail && report.locationDetail.trim().length > 0
      ? `${locationBase} — ${report.locationDetail}`
      : locationBase;
  const handoverLabel =
    report.type === "found" ? getHandoverMethodLabel(report.handoverMethod) : null;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href={`/browse?type=${report.type}`} className="font-medium text-navy hover:underline">
          &larr; Back to {typeLabel} items
        </Link>
      </nav>

      {justCreated && (
        <Alert variant="success" title="Your report is live">
          Potential matches and updates will appear on your dashboard as they
          become available.
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="overflow-hidden lg:col-span-3">
          <div className="relative flex aspect-[16/10] w-full items-center justify-center bg-subtle">
            {report.photoUrl ? (
              <Image
                src={report.photoUrl}
                alt={`${typeLabel} item: ${report.title}`}
                width={800}
                height={500}
                sizes="(max-width: 1023px) 100vw, 660px"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center text-muted">
                <ImagePlaceholderIcon className="h-10 w-10" />
                <p className="text-sm font-medium">
                  {report.hasPrivatePhoto
                    ? "Photo withheld to protect privacy"
                    : "No photo attached to this report"}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={report.type}>{typeLabel}</Badge>
              <Badge variant={report.status}>{getStatusLabel(report.status)}</Badge>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {report.title}
            </h1>

            <div className="space-y-2 border-t border-border-subtle pt-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
                Description
              </h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink sm:text-base">
                {report.description}
              </p>
            </div>
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card className="space-y-4 p-6">
            <h2 className="text-base font-bold text-ink">Item details</h2>

            <dl className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <TagIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <dt className="text-xs font-medium text-muted">Category</dt>
                  <dd className="font-semibold text-ink">{categoryLabel}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <dt className="text-xs font-medium text-muted">Campus location</dt>
                  <dd className="font-semibold text-ink">{locationText}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <dt className="text-xs font-medium text-muted">
                    {report.type === "lost" ? "Date lost" : "Date found"}
                  </dt>
                  <dd className="font-semibold text-ink">
                    {formatDateLabel(report.incidentDate)}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <div>
                  <dt className="text-xs font-medium text-muted">Posted</dt>
                  <dd className="font-semibold text-ink">{formatDateLabel(report.createdAt)}</dd>
                </div>
              </div>

              {handoverLabel && (
                <div className="flex items-start gap-2.5">
                  <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-found-ink" />
                  <div>
                    <dt className="text-xs font-medium text-muted">Handover preference</dt>
                    <dd className="font-semibold text-ink">{handoverLabel}</dd>
                  </div>
                </div>
              )}
            </dl>
          </Card>

          {report.type === "lost" && (
            <Card className="space-y-3 border-lost-border bg-lost-soft p-5">
              <p className="text-sm font-semibold text-lost-ink">
                Have you spotted this item on campus?
              </p>
              <Button href="/reports/new?type=found" variant="found" size="sm" className="w-full">
                Found something similar? Report it
              </Button>
            </Card>
          )}

          {claimPanelState === "claim_form" && (
            <ClaimSubmitForm reportId={report.id} />
          )}

          {claimPanelState === "login_prompt" && (
            <Card className="space-y-3 p-5">
              <h2 className="text-base font-bold text-navy">Is this yours?</h2>
              <p className="text-xs text-muted">
                Sign in with your CampusFind account to submit private proof of
                ownership to the finder.
              </p>
              <Button
                href={`/login?next=${encodeURIComponent(`/reports/${report.id}`)}`}
                variant="primary"
                size="sm"
                className="w-full"
              >
                Sign in to claim this item
              </Button>
            </Card>
          )}

          {viewerContext.ownClaim && (
            <ClaimStatusCard
              claim={viewerContext.ownClaim}
              handoverMethodLabel={handoverLabel}
              reportResolved={report.status === "resolved"}
            />
          )}

          {showFlagForm && (
            <FlagReportForm
              reportId={report.id}
              alreadyFlagged={viewerContext.hasFlagged}
            />
          )}
        </div>
      </div>

      {viewerContext.isOwner && report.type === "found" && (
        <OwnerClaimsPanel
          reportId={report.id}
          reportStatus={report.status}
          claims={viewerContext.ownedReportClaims}
          hasAcceptedClaim={viewerContext.hasAcceptedClaim}
        />
      )}

      {ownerPrivateDetails && (
        <Card className="space-y-4 border-navy/20 bg-surface p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <ShieldCheckIcon className="h-5 w-5 text-navy" />
            <h2 className="text-base font-bold text-navy">
              Private details (only you can see this)
            </h2>
          </div>

          {ownerPrivateDetails.privatePhotoUrl && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted">
                Private item photo (temporary 60-second signed link)
              </p>
              <div className="overflow-hidden rounded-xl border border-border bg-subtle p-2">
                {/* Plain <img> is intentional: short-lived private signed URLs must not pass through Next's image optimization proxy or cache. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ownerPrivateDetails.privatePhotoUrl}
                  alt={`Private photo for ${report.title}`}
                  width={800}
                  height={500}
                  className="max-h-96 w-auto rounded-lg object-contain"
                />
              </div>
            </div>
          )}

          {ownerPrivateDetails.privateNotes && (
            <div className="space-y-1">
              <h3 className="text-xs font-medium text-muted">
                Private verification details
              </h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
                {ownerPrivateDetails.privateNotes}
              </p>
            </div>
          )}

          {ownerPrivateDetails.handoverNote && (
            <div className="space-y-1">
              <h3 className="text-xs font-medium text-muted">
                Handover instructions
              </h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
                {ownerPrivateDetails.handoverNote}
              </p>
            </div>
          )}

          {!ownerPrivateDetails.privatePhotoUrl &&
            !ownerPrivateDetails.privateNotes &&
            !ownerPrivateDetails.handoverNote && (
              <p className="text-sm text-muted">
                You did not add any private notes or a private photo to this
                report.
              </p>
            )}
        </Card>
      )}

      {ownerMatches !== null && (
        <Card className="space-y-4 border-border bg-surface p-6">
          <div className="border-b border-border pb-3">
            <h2 className="text-base font-bold text-navy">Potential matches</h2>
            <p className="mt-1 text-xs text-muted">
              A match is only a suggestion. It does not prove ownership.
            </p>
          </div>

          {ownerMatches.length === 0 ? (
            <p className="text-sm text-muted">
              No strong matches found yet. New matching reports will trigger a
              notification.
            </p>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {ownerMatches.map((match) => (
                <li
                  key={match.id}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={match.confidence === "high" ? "active" : "matched"}
                      >
                        {match.confidence === "high"
                          ? "High match"
                          : "Possible match"}
                      </Badge>
                      <span className="text-xs text-muted">
                        {match.categoryLabel}
                      </span>
                    </div>
                    <Link
                      href={`/reports/${match.counterpartId}`}
                      className="block truncate text-sm font-semibold text-navy hover:underline"
                    >
                      {match.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {match.locationText} &bull; {formatDateLabel(match.incidentDate)}
                    </p>
                  </div>
                  <Button
                    href={`/reports/${match.counterpartId}`}
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                  >
                    View report
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

export default function ReportDetailPage({
  params,
  searchParams,
}: ReportDetailPageProps) {
  return (
    <section className="py-8 sm:py-12">
      <Container>
        <Suspense fallback={<ReportDetailSkeleton />}>
          <ReportDetailContent params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </section>
  );
}
