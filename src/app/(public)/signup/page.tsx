import { redirect } from "next/navigation";

/**
 * Legacy /signup route: CampusFind uses Google-only sign-in at /login.
 */
export default function SignupPage() {
  redirect("/login");
}
