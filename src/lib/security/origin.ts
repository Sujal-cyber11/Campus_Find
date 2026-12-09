import { NextResponse } from "next/server";

function parseHostFromUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Pure check verifying that a state-changing request carries an Origin header
 * whose host matches either the incoming request host or NEXT_PUBLIC_SITE_URL host.
 */
export function isSameOriginRequest(
  request: Request,
  siteUrlOverride?: string,
): boolean {
  const originHost = parseHostFromUrl(request.headers.get("origin"));
  if (!originHost) {
    return false;
  }

  const allowedHosts = new Set<string>();

  const headerHost = request.headers.get("host")?.trim().toLowerCase();
  if (headerHost) {
    allowedHosts.add(headerHost);
  }

  const urlHost = parseHostFromUrl(request.url);
  if (urlHost) {
    allowedHosts.add(urlHost);
  }

  const siteHost = parseHostFromUrl(
    siteUrlOverride ?? process.env.NEXT_PUBLIC_SITE_URL,
  );
  if (siteHost) {
    allowedHosts.add(siteHost);
  }

  return allowedHosts.has(originHost);
}

/**
 * Enforce same-origin Origin header checks on state-changing API route handlers.
 * Returns null when valid, or a 403 JSON response with Cache-Control: no-store.
 */
export function assertSameOrigin(
  request: Request,
  siteUrlOverride?: string,
): NextResponse | null {
  if (isSameOriginRequest(request, siteUrlOverride)) {
    return null;
  }

  return NextResponse.json(
    { ok: false, message: "Forbidden." },
    {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
