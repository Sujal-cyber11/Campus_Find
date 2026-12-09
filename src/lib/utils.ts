/**
 * Join conditional class names into a normalized space-delimited string.
 */
export function cn(...inputs: ReadonlyArray<string | false | null | undefined>): string {
  return inputs
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim())
    .join(" ");
}

/**
 * Format an ISO date string (YYYY-MM-DD or full ISO timestamp) into a short readable label.
 */
export function formatDateLabel(isoDate: string): string {
  const datePart = isoDate.split("T")[0];
  if (!datePart) {
    return "Unknown date";
  }

  const parts = datePart.split("-");
  if (parts.length !== 3) {
    return "Unknown date";
  }

  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return "Unknown date";
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate);
}
