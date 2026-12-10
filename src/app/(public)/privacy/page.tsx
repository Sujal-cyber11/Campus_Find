import type { Metadata } from "next";
import { CONTACT_EMAIL, PROJECT_DISCLAIMER } from "@/components/layout/site-footer";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How CampusFind collects, protects, and handles student lost-and-found data, AI suggestions, and deletion requests.",
};

const DATA_COLLECTED = [
  "Account details: your email address and display name when you sign up or sign in.",
  "Reports: item titles, descriptions, category, campus location, incident date, private verification notes, handover notes, and optional item photos.",
  "Ownership claims: private claim evidence you submit to prove ownership of a found item, plus any finder review notes.",
  "Notifications: in-app alerts about potential matches, claim updates, and handover confirmations.",
] as const;

const SERVICE_PROVIDERS = [
  {
    name: "Supabase",
    role: "Database, user authentication, and public/private file storage.",
  },
  {
    name: "Vercel",
    role: "Web hosting and serverless delivery.",
  },
  {
    name: "Brevo",
    role: "Confirmation and authentication email delivery.",
  },
  {
    name: "Google",
    role: "Optional Google sign-in authentication and the Gemini API for optional AI assistance.",
  },
] as const;

export default function PrivacyPage() {
  return (
    <article className="py-12 sm:py-16">
      <Container className="max-w-4xl space-y-8">
        <header className="space-y-3 border-b border-border-subtle pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Last updated: December 2026
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="text-base leading-relaxed text-muted">
            CampusFind is designed to help ADGIPS students reunite lost items with their owners
            while keeping personal contact details and ownership proof private.
          </p>
        </header>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Data we collect" />
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink sm:text-base">
            {DATA_COLLECTED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Why we use your data" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            We collect and process this information solely to operate a campus lost-and-found
            service, display public item listings without personal contact details, match lost
            and found reports, coordinate claim reviews, and keep the platform safe from abuse.
          </p>
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Your personal data is never sold to advertisers, data brokers, or third parties.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Privacy controls and visibility" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Private item details, sensitive ID card and wallet photos, handover notes, and claim
            evidence are restricted to the specific people involved (such as the report owner,
            claimant after acceptance where applicable, and platform administrators).
          </p>
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Public lost-and-found listings never display your email address or personal contact
            details.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="AI suggestions (Google Gemini)" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            When you use optional AI assistance or when the matching engine runs, public report
            text and non-sensitive item photos may be sent to Google&apos;s Gemini API to suggest
            descriptions or compare potential matches.
          </p>
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Photos for sensitive categories (ID cards and wallets/cards) are never sent to Gemini.
            AI only provides suggestions and never approves claims, changes ownership, or controls
            account access.
          </p>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Service providers" />
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            CampusFind relies on the following infrastructure providers to run the service:
          </p>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink sm:text-base">
            {SERVICE_PROVIDERS.map((provider) => (
              <li key={provider.name}>
                <span className="font-semibold">{provider.name}:</span> {provider.role}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-4 p-6 sm:p-8">
          <SectionHeading title="Retention, deletion, and contact" />
          <p className="text-sm leading-relaxed text-ink sm:text-base">
            Reports automatically expire from public browsing after 60 days. If you would like to
            request deletion of your account and associated data, or if you have any privacy
            questions, email{" "}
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
