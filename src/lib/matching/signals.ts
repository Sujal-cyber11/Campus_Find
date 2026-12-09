import type { LocationCode, ReportCategory } from "@/lib/reports/constants";

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "by",
  "for",
  "from",
  "in",
  "is",
  "it",
  "item",
  "lost",
  "found",
  "my",
  "near",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "with",
]);

const RELATED_CATEGORY_PAIRS = new Set([
  "id_card:wallet_cards",
  "wallet_cards:id_card",
  "accessories:electronics",
  "electronics:accessories",
]);

const ADJACENT_LOCATION_PAIRS = new Set([
  "block_2_cse:computer_labs",
  "computer_labs:block_2_cse",
  "main_gate:parking_area",
  "parking_area:main_gate",
  "auditorium:canteen",
  "canteen:auditorium",
  "block_1_admin:central_library",
  "central_library:block_1_admin",
  "block_3_ece:block_4_it",
  "block_4_it:block_3_ece",
]);

const MS_PER_DAY = 86_400_000;

function isAsciiAlphaNum(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 97 && code <= 122) // a-z
  );
}

/**
 * Normalize text to lowercase alphanumeric tokens (>= 2 chars), excluding common stopwords.
 */
export function tokenize(input: string): Set<string> {
  const lower = input.toLowerCase();
  const tokens = new Set<string>();
  let start = -1;

  for (let i = 0; i <= lower.length; i += 1) {
    const isWordChar = i < lower.length && isAsciiAlphaNum(lower.charCodeAt(i));
    if (isWordChar) {
      if (start === -1) {
        start = i;
      }
    } else if (start !== -1) {
      const token = lower.slice(start, i);
      if (token.length >= 2 && !STOPWORDS.has(token)) {
        tokens.add(token);
      }
      start = -1;
    }
  }

  return tokens;
}

/**
 * Compute Jaccard similarity |A ∩ B| / |A ∪ B| in [0, 1].
 */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) {
      intersection += 1;
    }
  }

  if (intersection === 0) {
    return 0;
  }

  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Score category match: 1.0 exact, 0.5 related pairs, 0 otherwise.
 */
export function categorySignal(a: ReportCategory, b: ReportCategory): number {
  if (a === b) {
    return 1.0;
  }
  return RELATED_CATEGORY_PAIRS.has(`${a}:${b}`) ? 0.5 : 0;
}

/**
 * Score campus location proximity: 1.0 same (non-other), 0.6 adjacent pairs,
 * 0.4 both "other" with overlapping normalized detail tokens, else 0.
 */
export function locationSignal(
  locA: LocationCode,
  detailA: string | null | undefined,
  locB: LocationCode,
  detailB: string | null | undefined,
): number {
  if (locA === "other" && locB === "other") {
    const tokensA = tokenize(detailA ?? "");
    const tokensB = tokenize(detailB ?? "");
    for (const token of tokensA) {
      if (tokensB.has(token)) {
        return 0.4;
      }
    }
    return 0;
  }

  if (locA === locB) {
    return 1.0;
  }

  return ADJACENT_LOCATION_PAIRS.has(`${locA}:${locB}`) ? 0.6 : 0;
}

function parseUtcDateMs(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const parts = isoDate.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const ms = Date.UTC(year, month - 1, day);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Linearly decay date proximity over 14 days: max(0, 1 - abs(daysDiff) / 14).
 */
export function dateSignal(dateA: string, dateB: string): number {
  const msA = parseUtcDateMs(dateA);
  const msB = parseUtcDateMs(dateB);
  if (msA === null || msB === null) {
    return 0;
  }
  const daysDiff = Math.abs(msA - msB) / MS_PER_DAY;
  return Math.max(0, 1 - daysDiff / 14);
}
