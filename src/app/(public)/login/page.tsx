import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";
import { getSafeRedirectPath } from "@/lib/auth/redirect";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to CampusFind with Google to post reports, submit claims, and view matches.",
};

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawNext = typeof params.next === "string" ? params.next : undefined;
  const nextPath = getSafeRedirectPath(rawNext);
  const suspendedNotice = params.error === "suspended";
  const oauthErrorNotice = params.error === "oauth";

  return (
    <LoginForm
      nextPath={nextPath}
      suspendedNotice={suspendedNotice}
      oauthErrorNotice={oauthErrorNotice}
    />
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <div className="mx-auto max-w-md">
          <Card className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-ink">Sign in to CampusFind</h1>
              <p className="mt-1.5 text-sm text-muted">
                Access your dashboard, report items, and review ownership claims.
              </p>
            </div>

            <Suspense
              fallback={
                <div className="space-y-4">
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
              }
            >
              <LoginContent searchParams={searchParams} />
            </Suspense>
          </Card>
        </div>
      </Container>
    </section>
  );
}
