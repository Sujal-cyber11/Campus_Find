import { BrowseSkeleton } from "@/app/(public)/browse/page";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function BrowseLoading() {
  return (
    <section className="py-8 sm:py-12">
      <Container className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
        <BrowseSkeleton />
      </Container>
    </section>
  );
}
