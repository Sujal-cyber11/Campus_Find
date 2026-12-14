"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/icons";
import { googleSignInAction, type AuthFormState } from "@/lib/auth/actions";

interface GoogleAuthButtonProps {
  nextPath: string;
}

const INITIAL_STATE: AuthFormState = {};

export function GoogleAuthButton({ nextPath }: GoogleAuthButtonProps) {
  const [state, formAction, isPending] = useActionState(
    googleSignInAction,
    INITIAL_STATE,
  );

  return (
    <div className="space-y-3">
      {state.error && (
        <Alert variant="error" title="Google sign-in failed">
          {state.error}
        </Alert>
      )}

      <form action={formAction}>
        <input type="hidden" name="next" value={nextPath} />
        <Button
          type="submit"
          variant="secondary"
          size="md"
          loading={isPending}
          className="w-full focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          {!isPending && <GoogleIcon className="h-5 w-5 shrink-0" />}
          <span>{isPending ? "Connecting to Google..." : "Continue with Google"}</span>
        </Button>
      </form>
    </div>
  );
}
