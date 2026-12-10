"use client";

import Link from "next/link";
import { useActionState } from "react";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signupAction, type AuthFormState } from "@/lib/auth/actions";

interface SignupFormProps {
  nextPath: string;
}

const INITIAL_STATE: AuthFormState = {};

export function SignupForm({ nextPath }: SignupFormProps) {
  const [state, formAction, isPending] = useActionState(signupAction, INITIAL_STATE);

  const displayNameError = state.fieldErrors?.displayName?.[0];
  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <div className="space-y-5">
      <GoogleAuthButton nextPath={nextPath} />

      <div className="relative flex items-center" role="separator" aria-label="or">
        <div className="h-px flex-1 bg-border" />
        <span className="px-3 text-xs font-medium uppercase tracking-wider text-muted">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="next" value={nextPath} />

        {state.error && (
          <Alert variant="error" title="Could not create account">
            {state.error}
          </Alert>
        )}

      <Field
        label="Display name"
        htmlFor="signup-display-name"
        hint="2 to 60 characters. Shown to item owners only when a claim is reviewed."
        error={displayNameError}
        required
      >
        <Input
          id="signup-display-name"
          name="displayName"
          type="text"
          autoComplete="name"
          minLength={2}
          maxLength={60}
          required
          aria-invalid={displayNameError ? true : undefined}
          aria-describedby={
            displayNameError
              ? "signup-display-name-hint signup-display-name-error"
              : "signup-display-name-hint"
          }
          placeholder="Your name"
        />
      </Field>

      <Field label="Email address" htmlFor="signup-email" error={emailError} required>
        <Input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "signup-email-error" : undefined}
          placeholder="you@example.com"
        />
      </Field>

      <Field
        label="Password"
        htmlFor="signup-password"
        hint="Use 10 to 72 characters."
        error={passwordError}
        required
      >
        <Input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          maxLength={72}
          required
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={
            passwordError ? "signup-password-hint signup-password-error" : "signup-password-hint"
          }
          placeholder="Create a strong password"
        />
      </Field>

      <Button type="submit" variant="primary" size="md" loading={isPending} className="w-full">
        {isPending ? "Creating account..." : "Create account"}
      </Button>

      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <Link
          href={nextPath !== "/dashboard" ? `/login?next=${encodeURIComponent(nextPath)}` : "/login"}
          className="font-semibold text-navy hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
    </div>
  );
}
