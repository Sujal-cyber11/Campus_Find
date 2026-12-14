"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/rate-limit/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const notificationIdSchema = z.string().uuid();

const NOTIFICATION_READ_LIMIT = 120;
const NOTIFICATION_READ_ALL_LIMIT = 20;
const NOTIFICATION_RATE_WINDOW_SECONDS = 300;

async function checkNotificationRateLimit(
  key: string,
  limit: number,
): Promise<boolean> {
  try {
    const res = await consumeRateLimit(
      key,
      limit,
      NOTIFICATION_RATE_WINDOW_SECONDS,
    );
    return res.allowed;
  } catch {
    return false;
  }
}

/**
 * Mark a single notification owned by the active user as read via RLS (updates is_read only).
 * Enforces fail-closed per-user rate limiting (120 per 5 minutes).
 */
export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const user = await requireActiveUser();
  const rawId = formData.get("notificationId");
  const parsed = notificationIdSchema.safeParse(typeof rawId === "string" ? rawId : "");

  if (!parsed.success) {
    return;
  }

  const allowed = await checkNotificationRateLimit(
    `notifications:read:user:${user.id}`,
    NOTIFICATION_READ_LIMIT,
  );
  if (!allowed) {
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
 * Enforces fail-closed per-user rate limiting (20 per 5 minutes).
 */
export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await requireActiveUser();

  const allowed = await checkNotificationRateLimit(
    `notifications:read_all:user:${user.id}`,
    NOTIFICATION_READ_ALL_LIMIT,
  );
  if (!allowed) {
    return;
  }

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
