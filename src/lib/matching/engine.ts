import "server-only";
import { compareReportsSemantic, type PublicComparisonItem } from "@/lib/gemini/compare";
import { acquireGeminiBudget, type GeminiBudgetResult } from "@/lib/gemini/guard";
import {
  scoreCandidatePair,
  type MatchableReportFields,
  type MatchConfidence,
  type ScoredMatch,
} from "@/lib/matching/scoring";
import {
  insertServerNotifications,
  type NotificationInsertPayload,
} from "@/lib/notifications/service";
import { getLocationLabel, type ReportCategory } from "@/lib/reports/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const MATCHING_TOTAL_BUDGET_MS = 7000;
export const MATCHING_GEMINI_MIN_REMAINING_MS = 3000;
export const MATCHING_MAX_CANDIDATES = 50;
export const MATCHING_GEMINI_TOP_K = 5;
export const MATCHING_GEMINI_MIN_DET_SCORE = 30;
export const MATCHING_STORE_MIN_SCORE = 35;
const MATCHING_LOOKBACK_DAYS = 60;
const MS_PER_DAY = 86_400_000;

export interface InsertedMatchRow {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  confidence: MatchConfidence;
}

export interface MatchingAdminDb {
  fetchSourceReport(reportId: string): Promise<MatchableReportFields & { status: string } | null>;
  fetchOppositeCandidates(params: {
    oppositeType: "lost" | "found";
    excludeUserId: string;
    sinceIso: string;
    limit: number;
  }): Promise<MatchableReportFields[]>;
  insertMatchesIgnoreDuplicates(
    rows: ReadonlyArray<{
      lost_report_id: string;
      found_report_id: string;
      score: number;
      confidence: MatchConfidence;
      signal_breakdown: ScoredMatch["signalBreakdown"];
      used_gemini: boolean;
    }>,
  ): Promise<InsertedMatchRow[]>;
  markReportMatched(reportId: string): Promise<void>;
  insertNotifications(rows: ReadonlyArray<NotificationInsertPayload>): Promise<void>;
}

function createDefaultMatchingDb(): MatchingAdminDb {
  const admin = createSupabaseAdminClient();

  return {
    async fetchSourceReport(reportId: string) {
      const { data, error } = await admin
        .from("reports")
        .select(
          "id, user_id, type, category, title, description, location_code, location_detail, incident_date, status",
        )
        .eq("id", reportId)
        .maybeSingle();
      if (error || !data) {
        return null;
      }
      return data as unknown as MatchableReportFields & { status: string };
    },

    async fetchOppositeCandidates(params) {
      const { data, error } = await admin
        .from("reports")
        .select(
          "id, user_id, type, category, title, description, location_code, location_detail, incident_date",
        )
        .eq("type", params.oppositeType)
        .in("status", ["active", "matched"])
        .gte("created_at", params.sinceIso)
        .neq("user_id", params.excludeUserId)
        .order("created_at", { ascending: false })
        .limit(params.limit);

      if (error || !data) {
        return [];
      }
      return data as unknown as MatchableReportFields[];
    },

    async insertMatchesIgnoreDuplicates(rows) {
      if (rows.length === 0) {
        return [];
      }
      const { data, error } = await admin
        .from("matches")
        .upsert([...rows], {
          onConflict: "lost_report_id,found_report_id",
          ignoreDuplicates: true,
        })
        .select("id, lost_report_id, found_report_id, confidence");

      if (error || !data) {
        return [];
      }
      return data as unknown as InsertedMatchRow[];
    },

    async markReportMatched(reportId: string) {
      await admin.rpc("mark_report_matched", { p_report_id: reportId });
    },

    async insertNotifications(rows) {
      await insertServerNotifications(rows, admin);
    },
  };
}

export interface MatchingEngineDeps {
  db?: MatchingAdminDb;
  acquireBudget?: (userId: string) => Promise<GeminiBudgetResult>;
  compareSemantic?: typeof compareReportsSemantic;
  now?: () => number;
}

function toPublicComparisonItem(item: MatchableReportFields): PublicComparisonItem {
  const baseLocation = getLocationLabel(item.location_code);
  const locationLabel =
    item.location_detail && item.location_detail.trim().length > 0
      ? `${baseLocation} - ${item.location_detail.trim()}`
      : baseLocation;

  return {
    id: item.id,
    category: item.category as ReportCategory,
    title: item.title,
    description: item.description,
    locationLabel,
  };
}

/**
 * Run deterministic + optional Gemini-assisted matching for a newly created report.
 * Enforces a 7-second total budget and swallows all errors so report creation never fails.
 */
export async function runMatchingForReport(
  reportId: string,
  deps: MatchingEngineDeps = {},
): Promise<void> {
  const getNow = deps.now ?? (() => Date.now());
  const deadline = getNow() + MATCHING_TOTAL_BUDGET_MS;

  try {
    const db = deps.db ?? createDefaultMatchingDb();
    const acquireBudgetFn = deps.acquireBudget ?? ((uid: string) => acquireGeminiBudget(uid));
    const compareFn = deps.compareSemantic ?? compareReportsSemantic;

    const source = await db.fetchSourceReport(reportId);
    if (!source || (source.status !== "active" && source.status !== "matched")) {
      return;
    }

    const oppositeType = source.type === "lost" ? "found" : "lost";
    const sinceIso = new Date(
      getNow() - MATCHING_LOOKBACK_DAYS * MS_PER_DAY,
    ).toISOString();

    const rawCandidates = await db.fetchOppositeCandidates({
      oppositeType,
      excludeUserId: source.user_id,
      sinceIso,
      limit: MATCHING_MAX_CANDIDATES,
    });

    // Defense in depth: never match two reports belonging to the same user
    const candidates = rawCandidates.filter(
      (candidate) =>
        candidate.user_id !== source.user_id &&
        candidate.id !== source.id &&
        candidate.type === oppositeType,
    );

    if (candidates.length === 0) {
      return;
    }

    const deterministic = candidates.map((candidate) => ({
      candidate,
      scored: scoreCandidatePair({ source, candidate }),
    }));

    const topForGemini = deterministic
      .filter((entry) => entry.scored.score >= MATCHING_GEMINI_MIN_DET_SCORE)
      .sort((a, b) => b.scored.score - a.scored.score)
      .slice(0, MATCHING_GEMINI_TOP_K);

    let geminiMap: Map<string, number> = new Map();
    const remainingBeforeGemini = deadline - getNow();

    if (
      topForGemini.length > 0 &&
      remainingBeforeGemini >= MATCHING_GEMINI_MIN_REMAINING_MS
    ) {
      const budget = await acquireBudgetFn(source.user_id);
      const remainingAfterBudget = deadline - getNow();

      if (budget.ok && remainingAfterBudget >= MATCHING_GEMINI_MIN_REMAINING_MS) {
        const compareResult = await compareFn(
          toPublicComparisonItem(source),
          topForGemini.map((entry) => toPublicComparisonItem(entry.candidate)),
          remainingAfterBudget,
        );
        if (compareResult.ok) {
          geminiMap = compareResult.data;
        }
      }
    }

    const finalScored = candidates
      .map((candidate) => ({
        candidate,
        scored: scoreCandidatePair({
          source,
          candidate,
          geminiSimilarity: geminiMap.get(candidate.id),
        }),
      }))
      .filter(
        (entry) =>
          entry.scored.score >= MATCHING_STORE_MIN_SCORE &&
          entry.scored.confidence !== null,
      );

    if (finalScored.length === 0) {
      return;
    }

    const candidateById = new Map<string, MatchableReportFields>();
    for (const candidate of candidates) {
      candidateById.set(candidate.id, candidate);
    }

    const rowsToInsert = finalScored.map(({ candidate, scored }) => {
      const lostReportId = source.type === "lost" ? source.id : candidate.id;
      const foundReportId = source.type === "found" ? source.id : candidate.id;

      return {
        lost_report_id: lostReportId,
        found_report_id: foundReportId,
        score: scored.score,
        confidence: scored.confidence!,
        signal_breakdown: scored.signalBreakdown,
        used_gemini: scored.signalBreakdown.usedGemini,
      };
    });

    const insertedRows = await db.insertMatchesIgnoreDuplicates(rowsToInsert);
    if (insertedRows.length === 0) {
      return;
    }

    const notifications: NotificationInsertPayload[] = [];
    const reportsToMarkMatched = new Set<string>();

    for (const inserted of insertedRows) {
      if (inserted.confidence !== "high" && inserted.confidence !== "possible") {
        continue;
      }

      const counterpartId =
        source.type === "lost"
          ? inserted.found_report_id
          : inserted.lost_report_id;
      const counterpart = candidateById.get(counterpartId);
      if (!counterpart) {
        continue;
      }

      reportsToMarkMatched.add(inserted.lost_report_id);
      reportsToMarkMatched.add(inserted.found_report_id);

      notifications.push(
        {
          user_id: source.user_id,
          kind: "match_found",
          title: "Possible match for your report",
          body: `Potential match found: "${counterpart.title}"`,
          link_path: `/reports/${source.id}`,
        },
        {
          user_id: counterpart.user_id,
          kind: "match_found",
          title: "Possible match for your report",
          body: `Potential match found: "${source.title}"`,
          link_path: `/reports/${counterpart.id}`,
        },
      );
    }

    await Promise.all([
      ...Array.from(reportsToMarkMatched).map((id) => db.markReportMatched(id)),
      db.insertNotifications(notifications),
    ]);
  } catch {
    // Matching is non-blocking; failures must never break report creation.
  }
}
