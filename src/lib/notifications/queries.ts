import "server-only";
import { connection } from "next/server";
import { getSafeRedirectPath } from "@/lib/auth/redirect";
import { getCurrentUser, requireActiveUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface UserNotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

/**
 * Fetch the signed-in user's notifications ordered unread-first, newest-first via RLS.
 */
export async function getUserNotifications(): Promise<{
  items: UserNotificationItem[];
  error: string | null;
}> {
  const user = await requireActiveUser();
  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { items: [], error: "Notifications are temporarily unavailable." };
  }

  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link_path, is_read, created_at")
    .eq("user_id", user.id)
    .order("is_read", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !data) {
    return {
      items: [],
      error: "Unable to load notifications right now.",
    };
  }

  const items: UserNotificationItem[] = data.map((row) => ({
    id: String(row.id),
    kind: String(row.kind),
    title: String(row.title),
    body: String(row.body),
    linkPath: getSafeRedirectPath(
      typeof row.link_path === "string" && row.link_path.length > 0
        ? row.link_path
        : "/notifications",
    ),
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at),
  }));

  return { items, error: null };
}

/**
 * Return the unread notification count for the signed-in user via RLS,
 * or 0 for anonymous visitors or errors.
 */
export async function getUnreadNotificationCount(): Promise<number> {
  const user = await getCurrentUser();
  if (!user) {
    return 0;
  }

  await connection();

  try {
    const supabase = await createSupabaseServerClient();
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (error || typeof count !== "number") {
      return 0;
    }

    return count;
  } catch {
    return 0;
  }
}
