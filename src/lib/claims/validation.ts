import { z } from "zod";

export const FLAG_REASONS = [
  { code: "spam", label: "Spam or irrelevant listing" },
  { code: "inappropriate", label: "Inappropriate or offensive content" },
  { code: "personal_info", label: "Contains personal info (phone, email, ID number)" },
  { code: "fake", label: "Suspected fake or misleading report" },
  { code: "other", label: "Other issue" },
] as const;

export const FLAG_REASON_CODES = [
  "spam",
  "inappropriate",
  "personal_info",
  "fake",
  "other",
] as const;

export type FlagReason = (typeof FLAG_REASON_CODES)[number];

export const CLAIM_DECISIONS = ["accepted", "rejected"] as const;
export type ClaimDecision = (typeof CLAIM_DECISIONS)[number];

export const claimSchema = z.object({
  report_id: z.string().uuid("Invalid report identifier."),
  evidence_text: z
    .string()
    .trim()
    .min(15, "Please provide at least 15 characters describing proof of ownership.")
    .max(1000, "Evidence must be 1000 characters or fewer."),
});

export type ClaimInput = z.infer<typeof claimSchema>;

export const reviewSchema = z.object({
  claim_id: z.string().uuid("Invalid claim identifier."),
  decision: z.enum(CLAIM_DECISIONS, {
    message: "Please choose Accept or Reject.",
  }),
  reviewer_note: z
    .string()
    .trim()
    .max(300, "Note must be 300 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export type ReviewInput = z.infer<typeof reviewSchema>;

export const resolveReportSchema = z.object({
  report_id: z.string().uuid("Invalid report identifier."),
});

export const withdrawClaimSchema = z.object({
  claim_id: z.string().uuid("Invalid claim identifier."),
});

export const flagSchema = z.object({
  report_id: z.string().uuid("Invalid report identifier."),
  reason: z.enum(FLAG_REASON_CODES, {
    message: "Please choose a reason for reporting this listing.",
  }),
  details: z
    .string()
    .trim()
    .max(500, "Details must be 500 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export type FlagInput = z.infer<typeof flagSchema>;
