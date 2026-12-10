"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSafeRedirectPath } from "@/lib/auth/redirect";
import { loginSchema, signupSchema } from "@/lib/auth/validation";
import { getPublicEnv } from "@/lib/env";
import { readFormString as readStringField } from "@/lib/forms/form-data";
import {
  consumeRateLimit,
  extractClientIp,
  RateLimitUnavailableError,
} from "@/lib/rate-limit/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthFieldName = "displayName" | "email" | "password";

export interface AuthFormState {
  error?: string;
  fieldErrors?: Partial<Record<AuthFieldName, string[]>>;
}

const AUTH_LIMIT = 10;
const AUTH_WINDOW_SECONDS = 900;

function logSupabaseAuthError(
  action: "signup" | "login" | "oauth",
  error: { status?: number; code?: string; name?: string } | null,
): void {
  if (!error) {
    return;
  }
  console.error(
    `[auth:${action}]`,
    JSON.stringify({
      status: error.status ?? null,
      code: error.code ?? null,
      name: error.name ?? null,
    }),
  );
}

/**
 * Register a new student account via Supabase Auth, storing display_name in user metadata
 * so the handle_new_user database trigger creates the profile row.
 */
export async function signupAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signupSchema.safeParse({
    displayName: readStringField(formData, "displayName"),
    email: readStringField(formData, "email"),
    password: readStringField(formData, "password"),
  });

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const headerStore = await headers();
  const clientIp = extractClientIp(headerStore);

  try {
    const rateLimit = await consumeRateLimit(
      `auth:signup:ip:${clientIp}`,
      AUTH_LIMIT,
      AUTH_WINDOW_SECONDS,
    );
    if (!rateLimit.allowed) {
      return {
        error: "Too many sign-up attempts. Please wait 15 minutes and try again.",
      };
    }
  } catch (err) {
    if (err instanceof RateLimitUnavailableError) {
      return { error: "Authentication is temporarily unavailable. Please try again later." };
    }
    return { error: "Authentication is temporarily unavailable. Please try again later." };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { error: "Authentication is not configured yet. Please try again later." };
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        display_name: parsed.data.displayName,
      },
    },
  });

  if (error || !data.user) {
    logSupabaseAuthError("signup", error);
    // Generic message so account existence cannot be enumerated
    return {
      error: "Unable to create account with those details. Please check your input or try logging in.",
    };
  }

  const target = getSafeRedirectPath(readStringField(formData, "next"));
  redirect(target);
}

/**
 * Sign in an existing user with email and password via Supabase Auth.
 */
export async function loginAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: readStringField(formData, "email"),
    password: readStringField(formData, "password"),
  });

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const headerStore = await headers();
  const clientIp = extractClientIp(headerStore);

  try {
    const rateLimit = await consumeRateLimit(
      `auth:login:ip:${clientIp}`,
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
      return { error: "Authentication is temporarily unavailable. Please try again later." };
    }
    return { error: "Authentication is temporarily unavailable. Please try again later." };
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { error: "Authentication is not configured yet. Please try again later." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    logSupabaseAuthError("login", error);
    return {
      error: "Invalid email or password.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("account_status")
    .eq("id", data.user.id)
    .single();

  if (profile?.account_status === "suspended") {
    await supabase.auth.signOut();
    return {
      error: "Your account is currently suspended. Contact an administrator.",
    };
  }

  const target = getSafeRedirectPath(readStringField(formData, "next"));
  redirect(target);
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
  // Supabase Auth must have "Confirm email" enabled before turning on Google OAuth.
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString(),
    },
  });

  if (error || !data?.url) {
    logSupabaseAuthError("oauth", error);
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
