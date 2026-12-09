"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const notificationIdSchema = z.string().uuid();

/**
 * Mark a single notification owned by the active user as read via RLS (updates is_read only).
 */
export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const user = await requireActiveUser();
  const rawId = formData.get("notificationId");
  const parsed = notificationIdSchema.safeParse(typeof rawId === "string" ? rawId : "");

  if (!parsed.success) {
    return;
  }

  try {
    const supabase = await createSupabaseServerClient();
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", parsed.data)
      .eq("user_id", user.id)
      .eq("is_read", false);
  } catch {
    // Keep UI resilient; page revalidates cleanly.
  }

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

/**
 * Mark all unread notifications owned by the active user as read via RLS.
 */
export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await requireActiveUser();

  try {
    const supabase = await createSupabaseServerClient();
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);
  } catch {
    // Keep UI resilient.
  }

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}
