import "server-only";
import { z } from "zod";
import { CATEGORY_CODES, type ReportCategory } from "@/lib/reports/constants";

function clampedRequiredText(maxLength: number) {
  return z
    .string()
    .trim()
    .transform((value) => (value.length > maxLength ? value.slice(0, maxLength).trimEnd() : value))
    .refine((value) => value.length > 0, "Empty AI output");
}

export const PhotoDescSchema = z
  .object({
    titleSuggestion: clampedRequiredText(100),
    description: clampedRequiredText(400),
    categoryHint: z.enum(CATEGORY_CODES),
  })
  .strip();

export type PhotoDescOutput = z.infer<typeof PhotoDescSchema>;

export const ImproveSchema = z
  .object({
    improvedTitle: clampedRequiredText(100),
    improvedDescription: clampedRequiredText(600),
  })
  .strip();

export type ImproveOutput = z.infer<typeof ImproveSchema>;

export const CompareCandidateSchema = z
  .object({
    candidateId: z.string().uuid(),
    similarity: z.number().finite().min(0).max(1),
  })
  .strip();

export const CompareSchema = z.array(CompareCandidateSchema).max(5);

export type CompareCandidateScore = z.infer<typeof CompareCandidateSchema>;

/**
 * Parse and validate JSON returned by the photo-description Gemini prompt.
 */
export function parsePhotoDescJson(rawText: string): PhotoDescOutput | null {
  try {
    const parsed: unknown = JSON.parse(rawText);
    const result = PhotoDescSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * Parse and validate JSON returned by the description-improvement Gemini prompt.
 */
export function parseImproveJson(rawText: string): ImproveOutput | null {
  try {
    const parsed: unknown = JSON.parse(rawText);
    const result = ImproveSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * Parse a batched comparison JSON array.
 * Drops individual entries with out-of-range similarity (<0 or >1), non-finite numbers,
 * or unknown candidateIds rather than clamping or accepting unexpected IDs.
 * Returns null if the overall response is not valid JSON or not an array.
 */
export function parseCompareJson(
  rawText: string,
  allowedCandidateIds: ReadonlySet<string>,
): Map<string, number> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  const scores = new Map<string, number>();
  for (const item of parsed.slice(0, 5)) {
    const checked = CompareCandidateSchema.safeParse(item);
    if (!checked.success) {
      continue;
    }
    if (!allowedCandidateIds.has(checked.data.candidateId)) {
      continue;
    }
    if (!scores.has(checked.data.candidateId)) {
      scores.set(checked.data.candidateId, checked.data.similarity);
    }
  }

  return scores;
}

export const PHOTO_DESC_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    titleSuggestion: { type: "string" },
    description: { type: "string" },
    categoryHint: { type: "string", enum: [...CATEGORY_CODES] as ReportCategory[] },
  },
  required: ["titleSuggestion", "description", "categoryHint"],
  additionalProperties: false,
} as const;

export const IMPROVE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    improvedTitle: { type: "string" },
    improvedDescription: { type: "string" },
  },
  required: ["improvedTitle", "improvedDescription"],
  additionalProperties: false,
} as const;

export const COMPARE_RESPONSE_JSON_SCHEMA = {
  type: "array",
  maxItems: 5,
  items: {
    type: "object",
    properties: {
      candidateId: { type: "string" },
      similarity: { type: "number", minimum: 0, maximum: 1 },
    },
    required: ["candidateId", "similarity"],
    additionalProperties: false,
  },
} as const;
