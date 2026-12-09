import { z } from "zod";
import {
  CATEGORY_CODES,
  LOCATION_CODES,
  REPORT_TYPES,
  type LocationCode,
  type ReportCategory,
  type ReportType,
} from "@/lib/reports/constants";

export const reportIdSchema = z.string().uuid();

export function parseReportId(value: string): string | null {
  const result = reportIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parts = value.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

const optionalQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .optional()
  .catch(undefined);

const optionalCategorySchema = z
  .enum(CATEGORY_CODES)
  .optional()
  .catch(undefined);

const optionalLocationSchema = z
  .enum(LOCATION_CODES)
  .optional()
  .catch(undefined);

const optionalFromDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoCalendarDate)
  .optional()
  .catch(undefined);

const pageSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(200)
  .catch(1);

export const browseParamsSchema = z.object({
  type: z.enum(REPORT_TYPES).catch("found"),
  q: optionalQuerySchema,
  category: optionalCategorySchema,
  location: optionalLocationSchema,
  from: optionalFromDateSchema,
  page: pageSchema,
});

export interface BrowseParams {
  type: ReportType;
  q?: string;
  category?: ReportCategory;
  location?: LocationCode;
  from?: string;
  page: number;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }
  return undefined;
}

/**
 * Parse raw query parameters for /browse into safe, validated values with fallback defaults.
 */
export function parseBrowseParams(
  raw: Record<string, string | string[] | undefined>,
): BrowseParams {
  const parsed = browseParamsSchema.parse({
    type: firstParam(raw.type),
    q: firstParam(raw.q),
    category: firstParam(raw.category),
    location: firstParam(raw.location),
    from: firstParam(raw.from),
    page: firstParam(raw.page),
  });

  return {
    type: parsed.type,
    q: parsed.q,
    category: parsed.category,
    location: parsed.location,
    from: parsed.from,
    page: parsed.page,
  };
}
