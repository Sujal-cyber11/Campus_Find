const DEFAULT_REDIRECT_PATH = "/dashboard";

/**
 * Validate a post-authentication redirect target so only same-origin relative paths are allowed.
 */
export function getSafeRedirectPath(rawNext: string | null | undefined): string {
  if (typeof rawNext !== "string") {
    return DEFAULT_REDIRECT_PATH;
  }

  const trimmed = rawNext.trim();
  if (trimmed.length === 0) {
    return DEFAULT_REDIRECT_PATH;
  }

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return DEFAULT_REDIRECT_PATH;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (
      parsed.origin !== "http://localhost" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return DEFAULT_REDIRECT_PATH;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_REDIRECT_PATH;
  }
}
