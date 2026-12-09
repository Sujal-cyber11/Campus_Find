import "server-only";
import { callGeminiJson, type GeminiCallResult } from "@/lib/gemini/call";
import { DESCRIBE_PHOTO_SYSTEM_INSTRUCTION } from "@/lib/gemini/prompts";
import {
  parsePhotoDescJson,
  PHOTO_DESC_RESPONSE_JSON_SCHEMA,
} from "@/lib/gemini/schemas";
import { isSensitiveCategory, type ReportCategory } from "@/lib/reports/constants";
import type { AllowedImageMime } from "@/lib/uploads/validate";

export const DESCRIBE_TIMEOUT_MS = 8000;
const DESCRIBE_MAX_OUTPUT_TOKENS = 350;

export type DescribeItemPhotoResult =
  | { sensitive: true }
  | {
      sensitive: false;
      titleSuggestion: string;
      description: string;
      categoryHint: ReportCategory;
    };

/**
 * Ask Gemini to describe visible non-sensitive physical traits of an uploaded item photo.
 * Discards generated text if the detected category is sensitive (id_card or wallet_cards).
 */
export async function describeItemPhoto(
  buffer: Uint8Array,
  mime: AllowedImageMime,
): Promise<GeminiCallResult<DescribeItemPhotoResult>> {
  const base64 = Buffer.from(buffer).toString("base64");

  const result = await callGeminiJson({
    contents: [
      {
        text: "Analyze this lost-or-found item photo and return JSON with titleSuggestion, description, and categoryHint.",
      },
      {
        inlineData: {
          data: base64,
          mimeType: mime,
        },
      },
    ],
    systemInstruction: DESCRIBE_PHOTO_SYSTEM_INSTRUCTION,
    timeoutMs: DESCRIBE_TIMEOUT_MS,
    maxOutputTokens: DESCRIBE_MAX_OUTPUT_TOKENS,
    responseJsonSchema: PHOTO_DESC_RESPONSE_JSON_SCHEMA,
    parseOutput: parsePhotoDescJson,
  });

  if (!result.ok) {
    return result;
  }

  if (isSensitiveCategory(result.data.categoryHint)) {
    return { ok: true, data: { sensitive: true } };
  }

  return {
    ok: true,
    data: {
      sensitive: false,
      titleSuggestion: result.data.titleSuggestion,
      description: result.data.description,
      categoryHint: result.data.categoryHint,
    },
  };
}
