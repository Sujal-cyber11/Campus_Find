import "server-only";
import { z } from "zod";

const optionalNonEmpty = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const serverEnvSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().trim().min(1),
  GEMINI_API_KEY: optionalNonEmpty,
  GEMINI_MODEL: optionalNonEmpty,
  GEMINI_FALLBACK_MODEL: optionalNonEmpty,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parse and validate server-only environment variables without leaking values in error messages.
 */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse({
    SUPABASE_SECRET_KEY: source.SUPABASE_SECRET_KEY,
    GEMINI_API_KEY: source.GEMINI_API_KEY,
    GEMINI_MODEL: source.GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL: source.GEMINI_FALLBACK_MODEL,
  });

  if (!result.success) {
    const missingOrInvalid = Array.from(
      new Set(
        result.error.issues
          .map((issue) => issue.path[0])
          .filter((key): key is string => typeof key === "string"),
      ),
    );
    throw new Error(
      `Missing or invalid server environment variables: ${missingOrInvalid.join(", ")}`,
    );
  }

  return result.data;
}

/**
 * Read validated server-only environment variables from process.env.
 */
export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}
