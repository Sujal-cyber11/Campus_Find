import { describe, expect, it } from "vitest";
import { cn, formatDateLabel } from "@/lib/utils";

describe("cn", () => {
  it("joins valid class names and skips falsy values", () => {
    expect(cn("px-4", false, null, undefined, "  py-2  ", "")).toBe("px-4 py-2");
  });
});

describe("formatDateLabel", () => {
  it("formats a valid YYYY-MM-DD date in UTC", () => {
    expect(formatDateLabel("2026-12-09")).toBe("9 Dec 2026");
  });

  it("handles timestamps and rejects invalid calendar dates", () => {
    expect(formatDateLabel("2026-01-15T10:30:00Z")).toBe("15 Jan 2026");
    expect(formatDateLabel("2026-02-30")).toBe("Unknown date");
    expect(formatDateLabel("not-a-date")).toBe("Unknown date");
  });
});
