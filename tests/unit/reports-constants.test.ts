import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  CATEGORY_CODES,
  HANDOVER_METHOD_CODES,
  LOCATION_CODES,
  LOCATIONS,
  REPORT_STATUSES,
  SENSITIVE_CATEGORIES,
} from "@/lib/reports/constants";

describe("report constants integrity", () => {
  it("has no duplicates in any enum array", () => {
    expect(new Set(CATEGORY_CODES).size).toBe(CATEGORY_CODES.length);
    expect(new Set(SENSITIVE_CATEGORIES).size).toBe(SENSITIVE_CATEGORIES.length);
    expect(new Set(LOCATION_CODES).size).toBe(LOCATION_CODES.length);
    expect(new Set(HANDOVER_METHOD_CODES).size).toBe(HANDOVER_METHOD_CODES.length);
    expect(new Set(REPORT_STATUSES).size).toBe(REPORT_STATUSES.length);
    expect(CATEGORIES.length).toBe(CATEGORY_CODES.length);
    expect(LOCATIONS.length).toBe(LOCATION_CODES.length);
  });

  it("keeps SENSITIVE_CATEGORIES as a strict subset of CATEGORIES", () => {
    const allCategories = new Set<string>(CATEGORY_CODES);
    for (const sensitive of SENSITIVE_CATEGORIES) {
      expect(allCategories.has(sensitive)).toBe(true);
    }
    expect(SENSITIVE_CATEGORIES).toContain("id_card");
    expect(SENSITIVE_CATEGORIES).toContain("wallet_cards");
  });

  it("includes exactly 13 campus locations including 'other'", () => {
    expect(LOCATIONS.length).toBe(13);
    expect(LOCATION_CODES).toContain("other");
    const otherLoc = LOCATIONS.find((loc) => loc.code === "other");
    expect(otherLoc?.requiresDetail).toBe(true);
  });
});
