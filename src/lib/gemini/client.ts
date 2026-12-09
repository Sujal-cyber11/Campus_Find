import "server-only";
import { GoogleGenAI } from "@google/genai";
import { getServerEnv } from "@/lib/env.server";

export interface GeminiClientConfig {
  client: GoogleGenAI;
  model: string;
  fallbackModel?: string;
}

/**
 * Create a Gemini client and model configuration from server-only env vars.
 * Returns null if GEMINI_API_KEY or GEMINI_MODEL is missing or server env is unconfigured.
 */
export function getGeminiConfig(): GeminiClientConfig | null {
  let serverEnv;
  try {
    serverEnv = getServerEnv();
  } catch {
    return null;
  }

  if (!serverEnv.GEMINI_API_KEY || !serverEnv.GEMINI_MODEL) {
    return null;
  }

  return {
    client: new GoogleGenAI({ apiKey: serverEnv.GEMINI_API_KEY }),
    model: serverEnv.GEMINI_MODEL,
    fallbackModel:
      serverEnv.GEMINI_FALLBACK_MODEL &&
      serverEnv.GEMINI_FALLBACK_MODEL !== serverEnv.GEMINI_MODEL
        ? serverEnv.GEMINI_FALLBACK_MODEL
        : undefined,
  };
}

/**
 * Return an authenticated GoogleGenAI SDK instance, or null when GEMINI_API_KEY
 * or GEMINI_MODEL is unavailable.
 */
export function getGeminiClient(): GoogleGenAI | null {
  return getGeminiConfig()?.client ?? null;
}
