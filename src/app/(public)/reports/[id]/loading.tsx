import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function ReportDetailLoading() {
  return (
    <section className="py-8 sm:py-12">
      <Container className="space-y-6">
        <Skeleton className="h-6 w-40" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Skeleton className="aspect-[16/10] w-full lg:col-span-3" />
          <Skeleton className="h-80 w-full lg:col-span-2" />
        </div>
      </Container>
    </section>
  );
}
