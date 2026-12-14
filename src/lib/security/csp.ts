export interface BuildCspOptions {
  supabaseUrl?: string;
  isDevelopment?: boolean;
}

const GOOGLE_ACCOUNTS_ORIGIN = "https://accounts.google.com";

function parseOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Build the Content-Security-Policy-Report-Only header string.
 *
 * Deliberate compromise: `script-src` includes `'unsafe-inline'` instead of per-request
 * nonces because Next.js nonces force dynamic rendering on every route and would break
 * `cacheComponents` static/partial prerendering.
 */
export function buildReportOnlyCsp(options: BuildCspOptions = {}): string {
  const supabaseOrigin = parseOrigin(options.supabaseUrl);
  const isDev = Boolean(options.isDevelopment);

  const imgSources = ["'self'", "data:", "blob:"];
  const connectSources = ["'self'"];
  const formActionSources = ["'self'", GOOGLE_ACCOUNTS_ORIGIN];
  const scriptSources = ["'self'", "'unsafe-inline'"];

  if (isDev) {
    scriptSources.push("'unsafe-eval'");
  }

  if (supabaseOrigin) {
    imgSources.push(supabaseOrigin);
    connectSources.push(supabaseOrigin);
    formActionSources.push(supabaseOrigin);
  }

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    `img-src ${imgSources.join(" ")}`,
    `connect-src ${connectSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `script-src ${scriptSources.join(" ")}`,
    `form-action ${formActionSources.join(" ")}`,
  ];

  return directives.join("; ");
}
