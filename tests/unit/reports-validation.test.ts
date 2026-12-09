import { describe, expect, it } from "vitest";
import { browseParamsSchema, parseBrowseParams, parseReportId } from "@/lib/reports/validation";

describe("browseParamsSchema and parseBrowseParams", () => {
  it("parses valid browse filters cleanly", () => {
    const parsed = parseBrowseParams({
      type: "lost",
      q: "  scientific calculator ",
      category: "electronics",
      location: "block_2_cse",
      from: "2026-12-01",
      page: "3",
    });

    expect(parsed).toEqual({
      type: "lost",
      q: "scientific calculator",
      category: "electronics",
      location: "block_2_cse",
      from: "2026-12-01",
      page: 3,
    });
  });

  it("falls back safely on invalid or out-of-range values without throwing", () => {
    const fallback = browseParamsSchema.parse({
      type: "stolen",
      q: "a".repeat(101),
      category: "unknown_cat",
      location: "unknown_loc",
      from: "2026-02-30",
      page: "0",
    });

    expect(fallback).toEqual({
      type: "found",
      q: undefined,
      category: undefined,
      location: undefined,
      from: undefined,
      page: 1,
    });

    expect(parseBrowseParams({ page: "201" }).page).toBe(1);
    expect(parseBrowseParams({ page: "abc" }).page).toBe(1);
    expect(parseBrowseParams({ from: "not-a-date" }).from).toBeUndefined();
    expect(parseBrowseParams({ q: "   " }).q).toBeUndefined();
  });
});

describe("parseReportId", () => {
  it("accepts valid UUIDs and rejects invalid IDs", () => {
    expect(parseReportId("11111111-1111-4111-8111-111111111111")).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(parseReportId("not-a-uuid")).toBeNull();
    expect(parseReportId("")).toBeNull();
    expect(parseReportId("11111111-1111-4111-8111-111111111111; DROP TABLE reports")).toBeNull();
  });
});
