import {
  categorySignal,
  dateSignal,
  jaccard,
  locationSignal,
  tokenize,
} from "@/lib/matching/signals";
import type { LocationCode, ReportCategory } from "@/lib/reports/constants";

export const MATCH_WEIGHTS = {
  category: 35,
  description: 30,
  location: 20,
  date: 15,
} as const;

export type MatchConfidence = "high" | "possible" | "low";

export interface MatchableReportFields {
  id: string;
  user_id: string;
  type: "lost" | "found";
  category: ReportCategory;
  title: string;
  description: string;
  location_code: LocationCode;
  location_detail: string | null;
  incident_date: string;
}

export interface SignalBreakdown {
  category: number;
  description: number;
  location: number;
  date: number;
  usedGemini: boolean;
}

export interface ScoredMatch {
  score: number;
  confidence: MatchConfidence | null;
  signalBreakdown: SignalBreakdown;
}

/**
 * Map a 0..100 integer score to confidence tier, or null (< 35 discarded).
 */
export function getConfidenceBand(score: number): MatchConfidence | null {
  if (score >= 75) {
    return "high";
  }
  if (score >= 50) {
    return "possible";
  }
  if (score >= 35) {
    return "low";
  }
  return null;
}

function roundSignal(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Compute deterministic or Gemini-blended similarity score for a lost/found report pair.
 */
export function scoreCandidatePair(params: {
  source: MatchableReportFields;
  candidate: MatchableReportFields;
  geminiSimilarity?: number;
}): ScoredMatch {
  const { source, candidate, geminiSimilarity } = params;

  const catSig = categorySignal(source.category, candidate.category);
  const locSig = locationSignal(
    source.location_code,
    source.location_detail,
    candidate.location_code,
    candidate.location_detail,
  );
  const dtSig = dateSignal(source.incident_date, candidate.incident_date);

  const sourceTokens = tokenize(`${source.title} ${source.description}`);
  const candidateTokens = tokenize(`${candidate.title} ${candidate.description}`);
  const jaccardDesc = jaccard(sourceTokens, candidateTokens);

  const validGemini =
    typeof geminiSimilarity === "number" &&
    Number.isFinite(geminiSimilarity) &&
    geminiSimilarity >= 0 &&
    geminiSimilarity <= 1;

  const descSig = validGemini
    ? 0.7 * geminiSimilarity + 0.3 * jaccardDesc
    : jaccardDesc;

  const rawScore =
    catSig * MATCH_WEIGHTS.category +
    descSig * MATCH_WEIGHTS.description +
    locSig * MATCH_WEIGHTS.location +
    dtSig * MATCH_WEIGHTS.date;

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    score,
    confidence: getConfidenceBand(score),
    signalBreakdown: {
      category: roundSignal(catSig),
      description: roundSignal(descSig),
      location: roundSignal(locSig),
      date: roundSignal(dtSig),
      usedGemini: validGemini,
    },
  };
}
