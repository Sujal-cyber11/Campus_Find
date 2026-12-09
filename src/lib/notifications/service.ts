import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface NotificationInsertPayload {
  user_id: string;
  kind: "match_found" | "claim_received" | "claim_accepted" | "claim_rejected" | "report_moderated";
  title: string;
  body: string;
  link_path: string;
}

function clampText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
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
