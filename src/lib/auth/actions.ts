"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSafeRedirectPath } from "@/lib/auth/redirect";
import { getPublicEnv } from "@/lib/env";
import { readFormString as readStringField } from "@/lib/forms/form-data";
import {
  consumeRateLimit,
  extractClientIp,
  RateLimitUnavailableError,
} from "@/lib/rate-limit/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthFormState {
  error?: string;
}

const AUTH_LIMIT = 10;
const AUTH_WINDOW_SECONDS = 900;

function logSupabaseOAuthError(
  error: { status?: number; code?: string; name?: string } | null,
): void {
  if (!error) {
    return;
  }
  console.error(
    "[auth:oauth]",
    JSON.stringify({
      status: error.status ?? null,
      code: error.code ?? null,
      name: error.name ?? null,
    }),
  );
}

/**
 * Start Google OAuth sign-in via Supabase Auth, enforcing fail-closed IP rate limiting
 * and building redirectTo exclusively from NEXT_PUBLIC_SITE_URL.
 */
export async function googleSignInAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  void _prevState;

  const headerStore = await headers();
  const clientIp = extractClientIp(headerStore);

  try {
    const rateLimit = await consumeRateLimit(
      `auth:oauth:ip:${clientIp}`,
      AUTH_LIMIT,
      AUTH_WINDOW_SECONDS,
    );
    if (!rateLimit.allowed) {
      return {
        error: "Too many sign-in attempts. Please wait 15 minutes and try again.",
      };
    }
  } catch (err) {
    if (err instanceof RateLimitUnavailableError) {
      return {
        error: "Authentication is temporarily unavailable. Please try again later.",
      };
    }
    return {
      error: "Authentication is temporarily unavailable. Please try again later.",
    };
  }

  let callbackUrl: URL;
  let supabase;
  try {
    const { NEXT_PUBLIC_SITE_URL } = getPublicEnv();
    const safeNext = getSafeRedirectPath(readStringField(formData, "next"));
    callbackUrl = new URL("/auth/callback", NEXT_PUBLIC_SITE_URL);
    callbackUrl.searchParams.set("next", safeNext);
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      error: "Authentication is not configured yet. Please try again later.",
    };
  }

  // Account-linking safety: Do NOT link or merge identities manually.
  // Keep the Supabase Email provider disabled (Authentication > Providers > Email).
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString(),
    },
  });

  if (error || !data?.url) {
    logSupabaseOAuthError(error);
    return {
      error: "Could not start Google sign-in right now. Please try again.",
    };
  }

  redirect(data.url);
}

/**
 * Sign out the current user via POST Server Action and redirect to the homepage.
 */
export async function logoutAction(): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // Redirect even if client initialization failed
  }
  redirect("/");
}
