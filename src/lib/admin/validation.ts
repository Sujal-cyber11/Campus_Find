import { z } from "zod";

const optionalReason = z
  .string()
  .trim()
  .max(300, "Reason must be 300 characters or fewer.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const dismissFlagSchema = z.object({
  flag_id: z.string().uuid("Invalid flag identifier."),
  notes: optionalReason,
});

export const removeFlaggedReportSchema = z.object({
  flag_id: z.string().uuid("Invalid flag identifier."),
  report_id: z.string().uuid("Invalid report identifier."),
  reason: optionalReason,
});

export const setAccountStatusSchema = z.object({
  user_id: z.string().uuid("Invalid user identifier."),
  account_status: z.enum(["active", "suspended"], {
    message: "Invalid account status.",
  }),
  reason: optionalReason,
});
