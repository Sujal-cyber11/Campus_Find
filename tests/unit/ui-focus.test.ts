import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/reports/actions", () => ({
  createReportAction: vi.fn(),
}));

import { LostReportForm } from "@/components/reports/lost-report-form";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

function assertVisibleKeyboardFocus(classAttr: string | undefined) {
  expect(classAttr).toBeDefined();
  expect(classAttr).toContain("focus-visible:ring-2");
  expect(classAttr).toContain("focus-visible:ring-focus");
  expect(classAttr).toContain("focus-visible:ring-offset-2");
  expect(classAttr).toContain("focus:border-focus");
  expect(classAttr).not.toMatch(/(?:^|\s)focus:outline-none(?:\s|$)/);
}

describe("form control focus-visible styling", () => {
  it("renders Input with focus-visible ring and without bare focus:outline-none", () => {
    const html = renderToStaticMarkup(createElement(Input, { id: "test-input" }));
    const classMatch = html.match(/class="([^"]+)"/)?.[1];
    assertVisibleKeyboardFocus(classMatch);
  });

  it("renders Select with focus-visible ring and without bare focus:outline-none", () => {
    const html = renderToStaticMarkup(
      createElement(Select, { id: "test-select" }, createElement("option", { value: "a" }, "A")),
    );
    const classMatch = html.match(/class="([^"]+)"/)?.[1];
    assertVisibleKeyboardFocus(classMatch);
  });

  it("renders Textarea with focus-visible ring and without bare focus:outline-none", () => {
    const html = renderToStaticMarkup(createElement(Textarea, { id: "test-textarea" }));
    const classMatch = html.match(/class="([^"]+)"/)?.[1];
    assertVisibleKeyboardFocus(classMatch);
  });

  it("renders the report photo action buttons with focus-visible rings and without bare focus:outline-none", () => {
    const html = renderToStaticMarkup(
      createElement(LostReportForm, {
        todayIso: "2026-12-14",
        minDateIso: "2026-09-15",
      }),
    );
    for (const buttonId of ["report-photo-camera-btn", "report-photo-gallery-btn"]) {
      const btnMatch = html.match(new RegExp(`<button[^>]*id="${buttonId}"[^>]*>`))?.[0];
      expect(btnMatch).toBeDefined();
      const classMatch = btnMatch?.match(/class="([^"]+)"/)?.[1];
      expect(classMatch).toContain("focus-visible:ring-2");
      expect(classMatch).toContain("focus-visible:ring-focus");
      expect(classMatch).toContain("focus-visible:ring-offset-2");
      expect(classMatch).not.toMatch(/(?:^|\s)focus:outline-none(?:\s|$)/);
    }
  });
});
