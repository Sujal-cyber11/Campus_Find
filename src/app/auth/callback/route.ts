import { NextResponse } from "next/server";
import { getSafeRedirectPath } from "@/lib/auth/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

// Account-linking safety: Keep Supabase Auth "Confirm email" enabled before
// turning on the Google provider so unverified email accounts cannot auto-link
// with a verified Google login. Never link or merge identities manually.

/**
 * Handle Supabase PKCE OAuth callback: validate `next`, exchange the one-time
 * auth code for a cookie session, and redirect safely with no-store caching.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code")?.trim();
  const safeNext = getSafeRedirectPath(requestUrl.searchParams.get("next"));

  const redirectToError = () =>
    NextResponse.redirect(new URL("/login?error=oauth", requestUrl.origin), {
      headers: NO_STORE_HEADERS,
    });

  if (!code) {
    return redirectToError();
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectToError();
    }
  } catch {
    return redirectToError();
  }

  return NextResponse.redirect(new URL(safeNext, requestUrl.origin), {
    headers: NO_STORE_HEADERS,
  });
}
