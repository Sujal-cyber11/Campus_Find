import type { Metadata } from "next";
import { CONTACT_EMAIL, PROJECT_DISCLAIMER } from "@/components/layout/site-footer";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";

export const metadata: Metadata = {
  title: "Terms of Use",
  description:
    "Terms of Use for CampusFind, including acceptable use, campus handover safety, moderation, and disclaimer.",
};

const ACCEPTABLE_USE_RULES = [
  "Only post genuine lost or found item reports and truthful ownership claims.",
  "Do not submit false, misleading, spam, harassing, or fraudulent reports or claims.",
  "Do not type ID numbers, card numbers, phone numbers, or other sensitive personal data into public report fields.",
  "Do not attempt to bypass access controls, rate limits, or privacy protections.",
] as const;

export default function TermsPage() {
  return (
    <article className="py-12 sm:py-16">
      <Container className="max-w-4xl space-y-8">
        <header className="space-y-3 border-b border-border-subtle pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Last updated: December 2026
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Terms of Use
          </h1>
          <p className="text-base leading-relaxed text-muted">
            By accessing or using CampusFind, you agree to follow these basic rules so the
            campus lost-and-found board stays helpful and safe for everyone.
          </p>
        </header>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Acceptable use" />
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink sm:text-base">
            {ACCEPTABLE_USE_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Item recovery and campus handovers" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            CampusFind makes no guarantee that any lost item will be located, matched, or
            recovered. Potential matches and AI-generated suggestions are informational only and do
            not establish ownership.
          </p>
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Users arrange item handovers entirely at their own risk and should always meet in
            well-lit, public places on campus during daytime hours.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Moderation and account suspension" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Platform administrators may review flagged listings, remove or reject reports, and
            suspend accounts at any time if content violates these terms, exposes personal
            information, or appears fraudulent or abusive.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Service provided as is" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            CampusFind is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without any
            warranties, express or implied, regarding uptime, match accuracy, or the condition or
            return of any item.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Contact" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Questions, moderation inquiries, or takedown requests can be sent to{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-navy underline underline-offset-2"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </Card>

        <Alert variant="info" title="Independent project notice">
          {PROJECT_DISCLAIMER}
        </Alert>
      </Container>
    </article>
  );
}
