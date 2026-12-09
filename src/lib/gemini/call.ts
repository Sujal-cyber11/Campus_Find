import "server-only";
import { ApiError, type ContentListUnion } from "@google/genai";
import { getGeminiConfig } from "@/lib/gemini/client";
import { acquireModelQuota, GEMINI_UNAVAILABLE_MESSAGE } from "@/lib/gemini/guard";

export type GeminiCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

export interface CallGeminiJsonParams<T> {
  contents: ContentListUnion;
  systemInstruction: string;
  timeoutMs: number;
  maxOutputTokens: number;
  responseJsonSchema: unknown;
  parseOutput: (rawText: string) => T | null;
}

function getHttpStatusCode(err: unknown): number | null {
  if (err instanceof ApiError && typeof err.status === "number") {
    return err.status;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status?: unknown }).status === "number"
  ) {
    return (err as { status: number }).status;
  }
  return null;
}

function isRetryableFallbackStatus(status: number | null): boolean {
  return status === 429 || status === 503;
}

/**
 * Execute a single non-retried Gemini generateContent JSON call with strict timeout,
 * optional 429/503 single-shot fallback model, and Zod validation.
 * Never throws to callers and never exposes raw provider error text.
 */
export async function callGeminiJson<T>(
  params: CallGeminiJsonParams<T>,
): Promise<GeminiCallResult<T>> {
  const config = getGeminiConfig();
  if (!config) {
    return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
  }

  const runOnce = async (modelName: string): Promise<string | null> => {
    const response = await config.client.models.generateContent({
      model: modelName,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: params.responseJsonSchema,
        maxOutputTokens: params.maxOutputTokens,
        abortSignal: AbortSignal.timeout(params.timeoutMs),
        httpOptions: {
          timeout: params.timeoutMs,
          retryOptions: { attempts: 1 },
        },
      },
    });

    const text = response.text;
    return typeof text === "string" && text.trim().length > 0 ? text : null;
  };

  let rawText: string | null = null;
  try {
    rawText = await runOnce(config.model);
  } catch (primaryErr) {
    const status = getHttpStatusCode(primaryErr);
    if (!isRetryableFallbackStatus(status) || !config.fallbackModel) {
      return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
    }

    const fallbackQuota = await acquireModelQuota(config.fallbackModel);
    if (!fallbackQuota.ok) {
      return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
    }

    try {
      rawText = await runOnce(config.fallbackModel);
    } catch {
      return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
    }
  }

  if (!rawText) {
    return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
  }

  try {
    const parsed = params.parseOutput(rawText);
    if (parsed === null) {
      return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, message: GEMINI_UNAVAILABLE_MESSAGE };
  }
}
