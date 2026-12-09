import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { AlertCircleIcon } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <section className="py-16 sm:py-24">
      <Container>
        <Card className="mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-lost-soft text-lost-ink">
            <AlertCircleIcon className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">Page not found</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
            This page does not exist yet or the link has moved. Routes such as{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 text-xs font-semibold text-ink">
              /browse
            </code>
            ,{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 text-xs font-semibold text-ink">
              /reports/new
            </code>
            ,{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 text-xs font-semibold text-ink">
              /login
            </code>
            , and{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 text-xs font-semibold text-ink">
              /signup
            </code>{" "}
            are being built in upcoming steps.
          </p>
          <div className="mt-6 flex justify-center">
            <Button href="/" variant="primary">
              Back to Homepage
            </Button>
          </div>
        </Card>
      </Container>
    </section>
  );
}
