import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  runMatchingForReport,
  type MatchingAdminDb,
} from "@/lib/matching/engine";
import {
  getConfidenceBand,
  MATCH_WEIGHTS,
  scoreCandidatePair,
  type MatchableReportFields,
} from "@/lib/matching/scoring";
import {
  categorySignal,
  dateSignal,
  jaccard,
  locationSignal,
  tokenize,
} from "@/lib/matching/signals";

describe("matching signals", () => {
  it("tokenizes text by lowercasing, dropping stopwords and short tokens, and computes jaccard", () => {
    const a = tokenize("Lost my Black Casio calculator in Block-2!!");
    const b = tokenize("Found a black casio scientific calculator.");

    expect(a.has("black")).toBe(true);
    expect(a.has("casio")).toBe(true);
    expect(a.has("lost")).toBe(false);
    expect(a.has("in")).toBe(false);

    const sim = jaccard(a, b);
    expect(sim).toBeGreaterThan(0.4);
    expect(sim).toBeLessThan(1);
    expect(jaccard(new Set(), a)).toBe(0);
  });

  it("scores categories, locations (including adjacent pairs and 'other'), and date decay", () => {
    expect(categorySignal("electronics", "electronics")).toBe(1);
    expect(categorySignal("id_card", "wallet_cards")).toBe(0.5);
    expect(categorySignal("electronics", "accessories")).toBe(0.5);
    expect(categorySignal("keys", "clothing")).toBe(0);

    expect(locationSignal("central_library", null, "central_library", null)).toBe(1);
    expect(locationSignal("block_2_cse", null, "computer_labs", null)).toBe(0.6);
    expect(locationSignal("main_gate", null, "parking_area", null)).toBe(0.6);
    expect(locationSignal("canteen", null, "auditorium", null)).toBe(0.6);
    expect(locationSignal("block_1_admin", null, "central_library", null)).toBe(0.6);
    expect(locationSignal("block_3_ece", null, "block_4_it", null)).toBe(0.6);
    expect(locationSignal("canteen", null, "parking_area", null)).toBe(0);

    expect(
      locationSignal("other", "Near Block 3 stairs", "other", "Block 3 ground staircase"),
    ).toBe(0.4);
    expect(
      locationSignal("other", "Near seminar hall", "other", "Basketball court bench"),
    ).toBe(0);

    expect(dateSignal("2026-06-15", "2026-06-15")).toBe(1);
    expect(dateSignal("2026-06-15", "2026-06-08")).toBeCloseTo(0.5, 5);
    expect(dateSignal("2026-06-15", "2026-06-01")).toBe(0);
    expect(dateSignal("2026-06-15", "2026-05-31")).toBe(0);
  });
});

describe("matching scoring and thresholds", () => {
  it("uses fixed 35/30/20/15 weights and exact threshold boundaries", () => {
    expect(
      MATCH_WEIGHTS.category +
        MATCH_WEIGHTS.description +
        MATCH_WEIGHTS.location +
        MATCH_WEIGHTS.date,
    ).toBe(100);

    expect(getConfidenceBand(34)).toBeNull();
    expect(getConfidenceBand(35)).toBe("low");
    expect(getConfidenceBand(49)).toBe("low");
    expect(getConfidenceBand(50)).toBe("possible");
    expect(getConfidenceBand(74)).toBe("possible");
    expect(getConfidenceBand(75)).toBe("high");
  });

  it("computes deterministic and Gemini-blended scores correctly", () => {
    const source: MatchableReportFields = {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      type: "lost",
      category: "electronics",
      title: "Casio calculator",
      description: "Black scientific calculator lost near block two",
      location_code: "block_2_cse",
      location_detail: null,
      incident_date: "2026-06-15",
    };

    const candidate: MatchableReportFields = {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      type: "found",
      category: "electronics",
      title: "Scientific calculator",
      description: "Black Casio unit found inside lab",
      location_code: "computer_labs",
      location_detail: null,
      incident_date: "2026-06-15",
    };

    const detOnly = scoreCandidatePair({ source, candidate });
    expect(detOnly.signalBreakdown.usedGemini).toBe(false);
    expect(detOnly.signalBreakdown.category).toBe(1);
    expect(detOnly.signalBreakdown.location).toBe(0.6);
    expect(detOnly.signalBreakdown.date).toBe(1);

    const blended = scoreCandidatePair({
      source,
      candidate,
      geminiSimilarity: 0.95,
    });
    expect(blended.signalBreakdown.usedGemini).toBe(true);
    expect(blended.score).toBeGreaterThan(detOnly.score);
    expect(blended.confidence).toBe("high");
  });
});

describe("runMatchingForReport engine", () => {
  it("excludes same-user candidates, skips duplicate inserts, and creates notifications only for new high/possible matches", async () => {
    const sourceUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const otherUserId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const sourceId = "11111111-1111-4111-8111-111111111111";
    const sameUserCandidateId = "22222222-2222-4222-8222-222222222222";
    const otherCandidateId = "33333333-3333-4333-8333-333333333333";

    const markedIds: string[] = [];
    const sentNotifications: Array<{ user_id: string; body: string; link_path: string }> =
      [];
    const insertedPayloads: Array<{
      lost_report_id: string;
      found_report_id: string;
    }> = [];

    const mockDb: MatchingAdminDb = {
      async fetchSourceReport() {
        return {
          id: sourceId,
          user_id: sourceUserId,
          type: "lost",
          category: "keys",
          title: "Hostel bike keys",
          description: "Silver Honda key with black leather strap",
          location_code: "parking_area",
          location_detail: null,
          incident_date: "2026-06-15",
          status: "active",
        };
      },
      async fetchOppositeCandidates() {
        return [
          {
            id: sameUserCandidateId,
            user_id: sourceUserId,
            type: "found",
            category: "keys",
            title: "Hostel bike keys",
            description: "Silver Honda key with black leather strap",
            location_code: "parking_area",
            location_detail: null,
            incident_date: "2026-06-15",
          },
          {
            id: otherCandidateId,
            user_id: otherUserId,
            type: "found",
            category: "keys",
            title: "Honda silver key with black strap",
            description: "Found near parking area gate",
            location_code: "parking_area",
            location_detail: null,
            incident_date: "2026-06-15",
          },
        ];
      },
      async insertMatchesIgnoreDuplicates(rows) {
        for (const r of rows) {
          insertedPayloads.push({
            lost_report_id: r.lost_report_id,
            found_report_id: r.found_report_id,
          });
        }
        return rows.map((r) => ({
          id: "99999999-9999-4999-8999-999999999999",
          lost_report_id: r.lost_report_id,
          found_report_id: r.found_report_id,
          confidence: r.confidence,
        }));
      },
      async markReportMatched(id) {
        markedIds.push(id);
      },
      async insertNotifications(rows) {
        for (const n of rows) {
          sentNotifications.push({
            user_id: n.user_id,
            body: n.body,
            link_path: n.link_path,
          });
        }
      },
    };

    await runMatchingForReport(sourceId, {
      db: mockDb,
      acquireBudget: async () => ({
        ok: false,
        reason: "busy",
        message: "unavailable",
      }),
    });

    expect(insertedPayloads).toEqual([
      { lost_report_id: sourceId, found_report_id: otherCandidateId },
    ]);
    expect(markedIds).toEqual([sourceId, otherCandidateId]);
    expect(sentNotifications).toHaveLength(2);
    expect(sentNotifications[0]?.user_id).toBe(sourceUserId);
    expect(sentNotifications[0]?.body).toContain("Honda silver key");
    expect(sentNotifications[1]?.user_id).toBe(otherUserId);

    // Second run where DB ignores duplicates (returns []) must NOT emit notifications
    markedIds.length = 0;
    sentNotifications.length = 0;
    mockDb.insertMatchesIgnoreDuplicates = async () => [];

    await runMatchingForReport(sourceId, {
      db: mockDb,
      acquireBudget: async () => ({
        ok: false,
        reason: "busy",
        message: "unavailable",
      }),
    });

    expect(markedIds).toHaveLength(0);
    expect(sentNotifications).toHaveLength(0);
  });

  it("falls back to deterministic matching when Gemini fails or budget has under 3s remaining", async () => {
    const sourceId = "11111111-1111-4111-8111-111111111111";
    const candidateId = "33333333-3333-4333-8333-333333333333";
    const insertedUsedGemini: boolean[] = [];

    const mockDb: MatchingAdminDb = {
      async fetchSourceReport() {
        return {
          id: sourceId,
          user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          type: "lost",
          category: "keys",
          title: "Hostel bike keys",
          description: "Silver Honda key with black leather strap",
          location_code: "parking_area",
          location_detail: null,
          incident_date: "2026-06-15",
          status: "active",
        };
      },
      async fetchOppositeCandidates() {
        return [
          {
            id: candidateId,
            user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            type: "found",
            category: "keys",
            title: "Honda bike key black strap",
            description: "Found near parking area gate",
            location_code: "parking_area",
            location_detail: null,
            incident_date: "2026-06-15",
          },
        ];
      },
      async insertMatchesIgnoreDuplicates(rows) {
        for (const r of rows) {
          insertedUsedGemini.push(r.used_gemini);
        }
        return rows.map((r) => ({
          id: "99999999-9999-4999-8999-999999999999",
          lost_report_id: r.lost_report_id,
          found_report_id: r.found_report_id,
          confidence: r.confidence,
        }));
      },
      async markReportMatched() {},
      async insertNotifications() {},
    };

    const compareUnavailable = vi.fn().mockResolvedValue({
      ok: false,
      message: "AI suggestions are unavailable right now.",
    });

    await runMatchingForReport(sourceId, {
      db: mockDb,
      acquireBudget: async () => ({ ok: true }),
      compareSemantic: compareUnavailable,
    });

    expect(compareUnavailable).toHaveBeenCalledTimes(1);
    expect(insertedUsedGemini).toEqual([false]);

    // When less than 3s remain in the 7s budget, compareSemantic must be skipped
    insertedUsedGemini.length = 0;
    const compareSkipped = vi.fn();
    let tick = 0;
    await runMatchingForReport(sourceId, {
      db: mockDb,
      acquireBudget: async () => ({ ok: true }),
      compareSemantic: compareSkipped,
      now: () => {
        tick += 1;
        return tick === 1 ? 1_000_000 : 1_005_000;
      },
    });

    expect(compareSkipped).not.toHaveBeenCalled();
    expect(insertedUsedGemini).toEqual([false]);
  });

  it("stores low-confidence matches (35..49) without marking matched or sending notifications", async () => {
    const sourceId = "11111111-1111-4111-8111-111111111111";
    const candidateId = "33333333-3333-4333-8333-333333333333";
    const markedIds: string[] = [];
    const notificationsCount: number[] = [];

    const mockDb: MatchingAdminDb = {
      async fetchSourceReport() {
        return {
          id: sourceId,
          user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          type: "lost",
          category: "books_notes",
          title: "Discrete math notes",
          description: "Blue notebook",
          location_code: "canteen",
          location_detail: null,
          incident_date: "2026-06-15",
          status: "active",
        };
      },
      async fetchOppositeCandidates() {
        return [
          {
            id: candidateId,
            user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            type: "found",
            category: "books_notes",
            title: "Chemistry lab record",
            description: "Spiral cover",
            location_code: "parking_area",
            location_detail: null,
            incident_date: "2026-06-08",
          },
        ];
      },
      async insertMatchesIgnoreDuplicates(rows) {
        return rows.map((r) => ({
          id: "99999999-9999-4999-8999-999999999999",
          lost_report_id: r.lost_report_id,
          found_report_id: r.found_report_id,
          confidence: r.confidence,
        }));
      },
      async markReportMatched(id) {
        markedIds.push(id);
      },
      async insertNotifications(rows) {
        notificationsCount.push(rows.length);
      },
    };

    await runMatchingForReport(sourceId, {
      db: mockDb,
      acquireBudget: async () => ({ ok: false, reason: "busy", message: "off" }),
    });

    // Category 35 + Date(7d = 0.5*15 = 7.5) => 43 (low confidence)
    expect(markedIds).toHaveLength(0);
    expect(notificationsCount.every((c) => c === 0)).toBe(true);
  });
});
