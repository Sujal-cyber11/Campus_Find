export const REPORT_TYPES = ["lost", "found"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  lost: "Lost",
  found: "Found",
};

export const CATEGORIES = [
  { code: "electronics", label: "Electronics" },
  { code: "keys", label: "Keys" },
  { code: "books_notes", label: "Books & Notes" },
  { code: "accessories", label: "Accessories" },
  { code: "clothing", label: "Clothing" },
  { code: "id_card", label: "ID Card" },
  { code: "wallet_cards", label: "Wallet / Cards" },
  { code: "other", label: "Other" },
] as const;

export const CATEGORY_CODES = [
  "electronics",
  "keys",
  "books_notes",
  "accessories",
  "clothing",
  "id_card",
  "wallet_cards",
  "other",
] as const;

export type ReportCategory = (typeof CATEGORY_CODES)[number];

export const SENSITIVE_CATEGORIES = ["id_card", "wallet_cards"] as const;
export type SensitiveCategory = (typeof SENSITIVE_CATEGORIES)[number];

export const LOCATIONS = [
  { code: "main_gate", label: "Main Gate", requiresDetail: false },
  { code: "block_1_admin", label: "Block 1 (Admin)", requiresDetail: false },
  { code: "block_2_cse", label: "Block 2 (CSE)", requiresDetail: false },
  { code: "block_3_ece", label: "Block 3 (ECE)", requiresDetail: false },
  { code: "block_4_it", label: "Block 4 (IT)", requiresDetail: false },
  { code: "block_5_mech", label: "Block 5 (Mechanical)", requiresDetail: false },
  { code: "central_library", label: "Central Library", requiresDetail: false },
  { code: "canteen", label: "Canteen", requiresDetail: false },
  { code: "auditorium", label: "Auditorium", requiresDetail: false },
  { code: "computer_labs", label: "Computer Labs", requiresDetail: false },
  { code: "parking_area", label: "Parking Area", requiresDetail: false },
  { code: "sports_ground", label: "Sports Ground", requiresDetail: false },
  { code: "other", label: "Other", requiresDetail: true },
] as const;

export const LOCATION_CODES = [
  "main_gate",
  "block_1_admin",
  "block_2_cse",
  "block_3_ece",
  "block_4_it",
  "block_5_mech",
  "central_library",
  "canteen",
  "auditorium",
  "computer_labs",
  "parking_area",
  "sports_ground",
  "other",
] as const;

export type LocationCode = (typeof LOCATION_CODES)[number];

export const HANDOVER_METHODS = [
  { code: "direct", label: "Meet directly on campus" },
  {
    code: "collection_point",
    label: "Via a college collection point (only if one is available)",
  },
] as const;

export const HANDOVER_METHOD_CODES = ["direct", "collection_point"] as const;
export type HandoverMethod = (typeof HANDOVER_METHOD_CODES)[number];

export const REPORT_STATUSES = [
  "pending",
  "active",
  "matched",
  "claim_pending",
  "resolved",
  "expired",
  "rejected",
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  pending: "Pending",
  active: "Active",
  matched: "Potential match",
  claim_pending: "Claim pending",
  resolved: "Resolved",
  expired: "Expired",
  rejected: "Rejected",
};

const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((item) => [item.code, item.label]),
);

const LOCATION_LABEL_MAP: Record<string, string> = Object.fromEntries(
  LOCATIONS.map((item) => [item.code, item.label]),
);

const HANDOVER_LABEL_MAP: Record<string, string> = Object.fromEntries(
  HANDOVER_METHODS.map((item) => [item.code, item.label]),
);

/**
 * Return the human-readable label for a report category code.
 */
export function getCategoryLabel(code: string): string {
  return CATEGORY_LABEL_MAP[code] ?? "Other";
}

/**
 * Return the human-readable label for an ADGIPS campus location code.
 */
export function getLocationLabel(code: string): string {
  return LOCATION_LABEL_MAP[code] ?? "Other";
}

/**
 * Return the human-readable label for a found-item handover method code, or null.
 */
export function getHandoverMethodLabel(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return HANDOVER_LABEL_MAP[code] ?? null;
}

/**
 * Return the display label for a report status code.
 */
export function getStatusLabel(status: string): string {
  if (status in REPORT_STATUS_LABELS) {
    return REPORT_STATUS_LABELS[status as ReportStatus];
  }
  return "Unknown";
}

/**
 * Return true when a report category requires private-bucket photo storage.
 */
export function isSensitiveCategory(category: string): boolean {
  return (SENSITIVE_CATEGORIES as ReadonlyArray<string>).includes(category);
}
