"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

interface BrowseErrorProps {
  reset: () => void;
}

export default function BrowseError({ reset }: BrowseErrorProps) {
  return (
    <section className="py-12 sm:py-16">
      <Container className="max-w-xl space-y-4">
        <Alert variant="error" title="Something went wrong">
          Unable to load browse listings right now. Please try again.
        </Alert>
        <div className="flex gap-3">
          <Button type="button" variant="primary" size="sm" onClick={() => reset()}>
            Retry
          </Button>
          <Button href="/" variant="secondary" size="sm">
            Back to Homepage
          </Button>
        </div>
      </Container>
    </section>
  );
}
