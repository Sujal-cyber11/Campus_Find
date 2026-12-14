import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { Alert } from "@/components/ui/alert";

interface LoginFormProps {
  nextPath: string;
  suspendedNotice?: boolean;
  oauthErrorNotice?: boolean;
}

export function LoginForm({
  nextPath,
  suspendedNotice = false,
  oauthErrorNotice = false,
}: LoginFormProps) {
  return (
    <div className="space-y-5">
      {suspendedNotice && (
        <Alert variant="error" title="Account suspended">
          Your account is currently suspended. Contact an administrator for assistance.
        </Alert>
      )}

      {oauthErrorNotice && (
        <Alert variant="error" title="Google sign-in failed">
          Could not complete Google sign-in. Please try again.
        </Alert>
      )}

      <p className="text-sm leading-relaxed text-muted">
        Sign in with your Google account. We only use your name and email.
      </p>

      <GoogleAuthButton nextPath={nextPath} />
    </div>
  );
}
