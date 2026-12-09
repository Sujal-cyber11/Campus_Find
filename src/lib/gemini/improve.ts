import "server-only";
import { callGeminiJson, type GeminiCallResult } from "@/lib/gemini/call";
import {
  IMPROVE_DESCRIPTION_SYSTEM_INSTRUCTION,
  wrapUserData,
} from "@/lib/gemini/prompts";
import {
  IMPROVE_RESPONSE_JSON_SCHEMA,
  parseImproveJson,
  type ImproveOutput,
} from "@/lib/gemini/schemas";
import { getCategoryLabel, type ReportCategory } from "@/lib/reports/constants";

export const IMPROVE_TIMEOUT_MS = 6000;

export interface ImproveDescriptionInput {
  category: ReportCategory;
  title: string;
  description: string;
}

/**
 * Rephrase and structure a user-authored title and description without inventing facts.
 */
export async function improveDescription(
  input: ImproveDescriptionInput,
): Promise<GeminiCallResult<ImproveOutput>> {
  const categoryLabel = getCategoryLabel(input.category);

  const promptContent = [
    `Item category: ${categoryLabel}`,
    wrapUserData("Title", input.title, 100),
    wrapUserData("Description", input.description, 1000),
    "Return improved JSON using only facts explicitly stated in the user data above.",
  ].join("\n\n");

  return callGeminiJson({
    contents: promptContent,
    systemInstruction: IMPROVE_DESCRIPTION_SYSTEM_INSTRUCTION,
    timeoutMs: IMPROVE_TIMEOUT_MS,
    maxOutputTokens: 450,
    responseJsonSchema: IMPROVE_RESPONSE_JSON_SCHEMA,
    parseOutput: parseImproveJson,
  });
}
