import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupForm } from "@/components/auth/signup-form";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";
import { getSafeRedirectPath } from "@/lib/auth/redirect";

export const metadata: Metadata = {
  title: "Sign up",
  description: "Create a CampusFind student account to report lost or found items at ADGIPS.",
};

interface SignupPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function SignupContent({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const rawNext = typeof params.next === "string" ? params.next : undefined;
  const nextPath = getSafeRedirectPath(rawNext);

  return <SignupForm nextPath={nextPath} />;
}

export default function SignupPage({ searchParams }: SignupPageProps) {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <div className="mx-auto max-w-md">
          <Card className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-ink">Create your account</h1>
              <p className="mt-1.5 text-sm text-muted">
                Built for ADGIPS students. Your email is never shown publicly on listings.
              </p>
            </div>

            <Suspense
              fallback={
                <div className="space-y-4">
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
              }
            >
              <SignupContent searchParams={searchParams} />
            </Suspense>
          </Card>
        </div>
      </Container>
    </section>
  );
}
