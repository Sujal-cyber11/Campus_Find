import "server-only";
import type {
  NotificationInsertPayload,
  NotificationKind,
} from "@/lib/notifications/builders";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type { NotificationInsertPayload, NotificationKind };

export interface CreateNotificationInput {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  linkPath: string;
}

function clampText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

/**
 * Insert a single server-generated notification using the admin (service-role) client.
 */
export async function createNotification(
  input: CreateNotificationInput,
  adminClient = createSupabaseAdminClient(),
): Promise<void> {
  await insertServerNotifications(
    [
      {
        user_id: input.userId,
        kind: input.kind,
        title: input.title,
        body: input.body,
        link_path: input.linkPath,
      },
    ],
    adminClient,
  );
}

/**
 * Insert server-generated notifications using the admin (service-role) client.
 * Callers must pass only non-sensitive public titles and internal relative link paths.
 */
export async function insertServerNotifications(
  rows: ReadonlyArray<NotificationInsertPayload>,
  adminClient = createSupabaseAdminClient(),
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const sanitized = rows.map((row) => ({
    user_id: row.user_id,
    kind: row.kind,
    title: clampText(row.title, 120),
    body: clampText(row.body, 300),
    link_path: clampText(row.link_path, 200),
  }));

  await adminClient.from("notifications").insert(sanitized);
}
