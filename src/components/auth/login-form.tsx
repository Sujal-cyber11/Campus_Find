"use client";

import Link from "next/link";
import { useActionState } from "react";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { loginAction, type AuthFormState } from "@/lib/auth/actions";

interface LoginFormProps {
  nextPath: string;
  suspendedNotice?: boolean;
  oauthErrorNotice?: boolean;
}

const INITIAL_STATE: AuthFormState = {};

export function LoginForm({
  nextPath,
  suspendedNotice = false,
  oauthErrorNotice = false,
}: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, INITIAL_STATE);

  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <div className="space-y-5">
      {suspendedNotice && !state.error && (
        <Alert variant="error" title="Account suspended">
          Your account is currently suspended. Contact an administrator for assistance.
        </Alert>
      )}

      {oauthErrorNotice && !state.error && (
        <Alert variant="error" title="Google sign-in failed">
          Could not complete Google sign-in. Please try again or sign in with email and password.
        </Alert>
      )}

      <GoogleAuthButton nextPath={nextPath} />

      <div className="relative flex items-center" role="separator" aria-label="or">
        <div className="h-px flex-1 bg-border" />
        <span className="px-3 text-xs font-medium uppercase tracking-wider text-muted">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="next" value={nextPath} />

        {state.error && (
          <Alert variant="error" title="Sign-in failed">
            {state.error}
          </Alert>
        )}

      <Field label="Email address" htmlFor="login-email" error={emailError} required>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "login-email-error" : undefined}
          placeholder="you@example.com"
        />
      </Field>

      <Field
        label="Password"
        htmlFor="login-password"
        hint="Must be 10 to 72 characters."
        error={passwordError}
        required
      >
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={10}
          maxLength={72}
          required
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={
            passwordError ? "login-password-hint login-password-error" : "login-password-hint"
          }
          placeholder="Enter your password"
        />
      </Field>

      <Button type="submit" variant="primary" size="md" loading={isPending} className="w-full">
        {isPending ? "Signing in..." : "Sign in"}
      </Button>

      <p className="text-center text-sm text-muted">
        New to CampusFind?{" "}
        <Link
          href={nextPath !== "/dashboard" ? `/signup?next=${encodeURIComponent(nextPath)}` : "/signup"}
          className="font-semibold text-navy hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
    </div>
  );
}
