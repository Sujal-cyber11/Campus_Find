import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  CalendarIcon,
  ImagePlaceholderIcon,
  MapPinIcon,
  TagIcon,
} from "@/components/ui/icons";

export interface ItemCardProps {
  type: "lost" | "found";
  title: string;
  category: string;
  location: string;
  dateLabel: string;
  imageUrl: string | null;
  hasPrivatePhoto?: boolean;
  href: string;
}

export function ItemCard({
  type,
  title,
  category,
  location,
  dateLabel,
  imageUrl,
  hasPrivatePhoto = false,
  href,
}: ItemCardProps) {
  const typeLabel = type === "lost" ? "Lost" : "Found";

  return (
    <Card interactive className="flex h-full flex-col overflow-hidden">
      <Link
        href={href}
        className="group flex h-full flex-col rounded-xl focus-visible:outline-offset-[-2px]"
      >
        <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden border-b border-border-subtle bg-subtle">
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={`${typeLabel} item: ${title}`}
              width={480}
              height={300}
              sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 360px"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 px-4 text-center text-muted">
              <ImagePlaceholderIcon className="h-8 w-8" />
              <span className="text-xs font-medium">
                {hasPrivatePhoto ? "Photo withheld to protect privacy" : "No public photo"}
              </span>
            </div>
          )}
          <div className="absolute left-3 top-3">
            <Badge variant={type}>{typeLabel}</Badge>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-4">
          <h3 className="line-clamp-2 text-base font-semibold text-ink group-hover:underline">
            {title}
          </h3>

          <dl className="mt-auto space-y-1.5 text-xs text-muted">
            <div className="flex items-center gap-1.5">
              <TagIcon className="h-3.5 w-3.5 shrink-0" />
              <dt className="sr-only">Category</dt>
              <dd className="truncate">{category}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
              <dt className="sr-only">Location</dt>
              <dd className="truncate">{location}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
              <dt className="sr-only">Date</dt>
              <dd>{dateLabel}</dd>
            </div>
          </dl>
        </div>
      </Link>
    </Card>
  );
}
