import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type UserRole = "user" | "admin";
export type AccountStatus = "active" | "suspended";

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  displayName: string;
  role: UserRole;
  accountStatus: AccountStatus;
}

/**
 * Load the authenticated user and authoritative profile record from the database.
 * Uses supabase.auth.getUser() (never getSession()) and queries public.profiles directly.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return null;
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, display_name, role, account_status")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return null;
  }

  const role: UserRole = profile.role === "admin" ? "admin" : "user";
  const accountStatus: AccountStatus =
    profile.account_status === "suspended" ? "suspended" : "active";

  return {
    id: user.id,
    email: user.email ?? null,
    displayName: typeof profile.display_name === "string" ? profile.display_name : "Student",
    role,
    accountStatus,
  };
}

/**
 * Require an authenticated user with an active account, redirecting otherwise.
 */
export async function requireActiveUser(): Promise<AuthenticatedUser> {
  await connection();
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    redirect("/login");
  }
  if (currentUser.accountStatus !== "active") {
    redirect("/login?error=suspended");
  }
  return currentUser;
}

/**
 * Require an active admin user verified against public.profiles in the database on every call.
 */
export async function requireAdmin(): Promise<AuthenticatedUser> {
  await connection();
  const currentUser = await requireActiveUser();
  if (currentUser.role !== "admin") {
    redirect("/dashboard");
  }
  return currentUser;
}
