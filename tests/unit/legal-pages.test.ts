import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "@/components/layout/site-footer";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";

describe("legal pages", () => {
  it("renders /privacy with one h1, last updated date, and contact email", () => {
    const html = renderToStaticMarkup(createElement(PrivacyPage));

    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain("Privacy Policy");
    expect(html).toContain("Last updated: December 2026");
    expect(html).toContain("sujalrastogi11@gmail.com");
    expect(html).toContain("CampusFind is an independent student project");
  });

  it("renders /terms with one h1, last updated date, and contact email", () => {
    const html = renderToStaticMarkup(createElement(TermsPage));

    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain("Terms of Use");
    expect(html).toContain("Last updated: December 2026");
    expect(html).toContain("sujalrastogi11@gmail.com");
    expect(html).toContain("CampusFind is an independent student project");
  });

  it("links /privacy and /terms from the site footer", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter));

    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });
});
