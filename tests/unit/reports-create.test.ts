import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReportSchema,
  hasConsecutiveDigits,
  isWithinIncidentDateWindow,
} from "@/lib/reports/validation";

const BASE_LOST_INPUT = {
  type: "lost" as const,
  category: "electronics" as const,
  title: "Casio calculator",
  description: "Black scientific calculator lost near the main block.",
  location_code: "block_2_cse" as const,
  incident_date: "2026-06-14",
  has_photo: false,
};

const BASE_FOUND_INPUT = {
  type: "found" as const,
  category: "keys" as const,
  title: "Silver keyring",
  description: "Found a silver keyring with a blue tag near the canteen.",
  location_code: "canteen" as const,
  incident_date: "2026-06-15",
  handover_method: "direct" as const,
  has_photo: true,
};

describe("hasConsecutiveDigits", () => {
  it("flags runs of 6 or more digits and allows shorter runs", () => {
    expect(hasConsecutiveDigits("Card 12345 only")).toBe(false);
    expect(hasConsecutiveDigits("Number 123456")).toBe(true);
    expect(hasConsecutiveDigits("ID 98-76-54-32")).toBe(false);
    expect(hasConsecutiveDigits("Roll 0123456789")).toBe(true);
  });
});

describe("createReportSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("enforces title boundary lengths (2/3/100/101)", () => {
    expect(createReportSchema.safeParse({ ...BASE_LOST_INPUT, title: "ab" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...BASE_LOST_INPUT, title: "abc" }).success).toBe(true);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, title: "x".repeat(100) }).success,
    ).toBe(true);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, title: "x".repeat(101) }).success,
    ).toBe(false);
  });

  it("enforces description boundary lengths (9/10/1000/1001)", () => {
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, description: "123456789" }).success,
    ).toBe(false);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, description: "1234567890" }).success,
    ).toBe(true);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, description: "a".repeat(1000) }).success,
    ).toBe(true);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, description: "a".repeat(1001) }).success,
    ).toBe(false);
  });

  it("requires location_detail iff location_code is other", () => {
    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        location_code: "other",
        location_detail: "",
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        location_code: "other",
        location_detail: "Outside Block 4 steps",
      }).success,
    ).toBe(true);
  });

  it("rejects future dates and dates older than 90 days", () => {
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, incident_date: "2026-06-16" }).success,
    ).toBe(false);
    expect(isWithinIncidentDateWindow("2026-03-17")).toBe(true);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, incident_date: "2026-03-17" }).success,
    ).toBe(true);
    expect(isWithinIncidentDateWindow("2026-03-16")).toBe(false);
    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, incident_date: "2026-03-16" }).success,
    ).toBe(false);
  });

  it("enforces found vs lost handover and photo requirements", () => {
    expect(createReportSchema.safeParse(BASE_FOUND_INPUT).success).toBe(true);

    expect(
      createReportSchema.safeParse({ ...BASE_FOUND_INPUT, handover_method: undefined }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({ ...BASE_FOUND_INPUT, has_photo: false }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({ ...BASE_LOST_INPUT, handover_method: "direct" }).success,
    ).toBe(false);
  });

  it("blocks 6+ consecutive digits in title or description for sensitive categories", () => {
    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        category: "id_card",
        title: "Student ID 202401",
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        category: "wallet_cards",
        description: "Brown leather wallet containing card ending 123456.",
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        category: "wallet_cards",
        title: "Brown leather wallet",
        description: "Dropped near the central library reading hall.",
      }).success,
    ).toBe(true);

    // Non-sensitive categories allow 6+ consecutive digits (e.g., model numbers)
    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        category: "electronics",
        title: "Calculator FX991122",
        description: "Scientific calculator with model serial 123456 on back.",
      }).success,
    ).toBe(true);
  });

  it("enforces optional field length limits and rejects invalid calendar dates or lost handover_note", () => {
    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        incident_date: "2026-02-30",
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        location_code: "other",
        location_detail: "d".repeat(121),
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        private_notes: "p".repeat(1001),
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_FOUND_INPUT,
        handover_method: "collection_point",
        handover_note: "h".repeat(500),
      }).success,
    ).toBe(true);

    expect(
      createReportSchema.safeParse({
        ...BASE_FOUND_INPUT,
        handover_note: "h".repeat(501),
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        ...BASE_LOST_INPUT,
        handover_note: "Cannot specify handover note on lost items",
      }).success,
    ).toBe(false);
  });
});
