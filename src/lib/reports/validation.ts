import { z } from "zod";
import {
  CATEGORY_CODES,
  HANDOVER_METHOD_CODES,
  isSensitiveCategory,
  LOCATION_CODES,
  REPORT_TYPES,
  type HandoverMethod,
  type LocationCode,
  type ReportCategory,
  type ReportType,
} from "@/lib/reports/constants";

export const reportIdSchema = z.string().uuid();

/**
 * Validate a route parameter as a UUID, returning the normalized string or null.
 */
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

const MS_PER_DAY = 86_400_000;
export const MAX_INCIDENT_AGE_DAYS = 90;

/**
 * Bounded O(n) check for runs of `minRun` or more ASCII digits.
 * Used to discourage users from entering ID or card numbers in sensitive categories.
 */
export function hasConsecutiveDigits(value: string, minRun = 6): boolean {
  let run = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      run += 1;
      if (run >= minRun) {
        return true;
      }
    } else {
      run = 0;
    }
  }
  return false;
}

/**
 * Check whether an ISO YYYY-MM-DD date string is not in the future
 * and is at most 90 days old relative to `referenceDate` (UTC day comparison).
 */
export function isWithinIncidentDateWindow(
  value: string,
  referenceDate: Date = new Date(),
): boolean {
  if (!isValidIsoCalendarDate(value)) {
    return false;
  }
  const parts = value.split("-");
  const dateMs = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const todayMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const diffDays = Math.floor((todayMs - dateMs) / MS_PER_DAY);
  return diffDays >= 0 && diffDays <= MAX_INCIDENT_AGE_DAYS;
}

const optionalTrimmedString = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const createReportSchema = z
  .object({
    type: z.enum(REPORT_TYPES, {
      message: "Please select whether the item was lost or found.",
    }),
    category: z.enum(CATEGORY_CODES, {
      message: "Please choose a valid category.",
    }),
    title: z
      .string()
      .trim()
      .min(3, "Title must be at least 3 characters.")
      .max(100, "Title must be 100 characters or fewer."),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters.")
      .max(1000, "Description must be 1000 characters or fewer."),
    location_code: z.enum(LOCATION_CODES, {
      message: "Please select a campus location.",
    }),
    location_detail: optionalTrimmedString(
      120,
      "Location detail must be 120 characters or fewer.",
    ),
    incident_date: z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, "Please enter a valid date.")
      .refine(
        (v) => isWithinIncidentDateWindow(v),
        "Date cannot be in the future or older than 90 days.",
      ),
    private_notes: optionalTrimmedString(
      1000,
      "Private notes must be 1000 characters or fewer.",
    ),
    handover_note: optionalTrimmedString(
      500,
      "Handover instructions must be 500 characters or fewer.",
    ),
    handover_method: z.preprocess(
      (val) => (val === "" || val === null ? undefined : val),
      z
        .enum(HANDOVER_METHOD_CODES, {
          message: "Please choose a valid handover preference.",
        })
        .optional(),
    ),
    has_photo: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.location_code === "other" && !data.location_detail) {
      ctx.addIssue({
        code: "custom",
        path: ["location_detail"],
        message: "Please describe the specific campus location.",
      });
    }

    if (data.type === "found") {
      if (!data.handover_method) {
        ctx.addIssue({
          code: "custom",
          path: ["handover_method"],
          message: "Please choose a handover preference.",
        });
      }
      if (!data.has_photo) {
        ctx.addIssue({
          code: "custom",
          path: ["photo"],
          message: "A photo is required when reporting a found item.",
        });
      }
    } else {
      if (data.handover_method !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["handover_method"],
          message: "Handover preference applies only to found items.",
        });
      }
      if (data.handover_note !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["handover_note"],
          message: "Handover instructions apply only to found items.",
        });
      }
    }

    if (isSensitiveCategory(data.category)) {
      if (hasConsecutiveDigits(data.title)) {
        ctx.addIssue({
          code: "custom",
          path: ["title"],
          message:
            "Do not include ID or card numbers (6 or more digits in a row) in the title.",
        });
      }
      if (hasConsecutiveDigits(data.description)) {
        ctx.addIssue({
          code: "custom",
          path: ["description"],
          message:
            "Do not include ID or card numbers (6 or more digits in a row) in the description.",
        });
      }
    }
  });

export interface ValidatedReportInput {
  type: ReportType;
  category: ReportCategory;
  title: string;
  description: string;
  location_code: LocationCode;
  location_detail?: string;
  incident_date: string;
  private_notes?: string;
  handover_note?: string;
  handover_method?: HandoverMethod;
  has_photo: boolean;
}
