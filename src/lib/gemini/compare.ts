import "server-only";
import { callGeminiJson, type GeminiCallResult } from "@/lib/gemini/call";
import {
  COMPARE_REPORTS_SYSTEM_INSTRUCTION,
  wrapUserData,
} from "@/lib/gemini/prompts";
import {
  COMPARE_RESPONSE_JSON_SCHEMA,
  parseCompareJson,
} from "@/lib/gemini/schemas";

export const COMPARE_TIMEOUT_MS = 5000;

export interface PublicComparisonItem {
  id: string;
  category: string;
  title: string;
  description: string;
  locationLabel: string;
}

/**
 * Compare one source report against up to 5 opposite-type candidates in a single batched
 * Gemini call using PUBLIC fields only.
 */
export async function compareReportsSemantic(
  source: PublicComparisonItem,
  candidates: ReadonlyArray<PublicComparisonItem>,
  timeoutMs: number = COMPARE_TIMEOUT_MS,
): Promise<GeminiCallResult<Map<string, number>>> {
  const limited = candidates.slice(0, 5);
  if (limited.length === 0) {
    return { ok: true, data: new Map() };
  }

  const allowedIds = new Set(limited.map((item) => item.id));
  const clampedTimeout = Math.max(1000, Math.min(timeoutMs, COMPARE_TIMEOUT_MS));

  const formatPublicItem = (label: string, item: PublicComparisonItem): string =>
    [
      label,
      `ID: ${item.id}`,
      wrapUserData("Category", item.category, 60),
      wrapUserData("Location", item.locationLabel, 140),
      wrapUserData("Title", item.title, 100),
      wrapUserData("Description", item.description, 1000),
    ].join("\n");

  const promptContent = [
    formatPublicItem("SOURCE REPORT", source),
    "--- CANDIDATE REPORTS ---",
    ...limited.map((candidate, index) =>
      formatPublicItem(`CANDIDATE ${index + 1}`, candidate),
    ),
  ].join("\n\n");

  return callGeminiJson({
    contents: promptContent,
    systemInstruction: COMPARE_REPORTS_SYSTEM_INSTRUCTION,
    timeoutMs: clampedTimeout,
    maxOutputTokens: 350,
    responseJsonSchema: COMPARE_RESPONSE_JSON_SCHEMA,
    parseOutput: (rawText) => parseCompareJson(rawText, allowedIds),
  });
}
