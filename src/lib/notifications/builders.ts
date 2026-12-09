export type NotificationKind =
  | "match_found"
  | "claim_received"
  | "claim_accepted"
  | "claim_rejected"
  | "report_moderated";

export interface NotificationInsertPayload {
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link_path: string;
}

export type ClaimNotificationEvent =
  | "claim_received"
  | "claim_accepted"
  | "claim_rejected"
  | "handover_confirmed";

function clampText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

/**
 * Build a safe, privacy-preserving notification payload for claim lifecycle events.
 * Uses only generic wording and the public report title; never reads or includes
 * claim evidence, reviewer notes, handover notes, claimant names, or emails.
 */
export function buildClaimNotification(params: {
  userId: string;
  event: ClaimNotificationEvent;
  reportId: string;
  publicReportTitle: string;
}): NotificationInsertPayload {
  const safeTitle = clampText(params.publicReportTitle.replace(/\s+/g, " "), 180);
  const linkPath = `/reports/${params.reportId}`;

  switch (params.event) {
    case "claim_received":
      return {
        user_id: params.userId,
        kind: "claim_received",
        title: "New ownership claim received",
        body: clampText(
          `Someone submitted an ownership claim for "${safeTitle}".`,
          300,
        ),
        link_path: clampText(linkPath, 200),
      };
    case "claim_accepted":
      return {
        user_id: params.userId,
        kind: "claim_accepted",
        title: "Your claim was accepted",
        body: clampText(
          `Your claim for "${safeTitle}" was accepted. View handover instructions on the report page.`,
          300,
        ),
        link_path: clampText(linkPath, 200),
      };
    case "claim_rejected":
      return {
        user_id: params.userId,
        kind: "claim_rejected",
        title: "Update on your claim",
        body: clampText(
          `Your claim for "${safeTitle}" was not accepted.`,
          300,
        ),
        link_path: clampText(linkPath, 200),
      };
    case "handover_confirmed":
      return {
        user_id: params.userId,
        kind: "claim_accepted",
        title: "Handover confirmed",
        body: clampText(
          `The finder confirmed handover for "${safeTitle}".`,
          300,
        ),
        link_path: clampText(linkPath, 200),
      };
  }
}
