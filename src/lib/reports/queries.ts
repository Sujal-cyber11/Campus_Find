import "server-only";
import { connection } from "next/server";
import { getCurrentUser, requireActiveUser } from "@/lib/auth/session";
import {
  getCategoryLabel,
  getLocationLabel,
  REPORT_STATUSES,
  type HandoverMethod,
  type LocationCode,
  type ReportCategory,
  type ReportStatus,
  type ReportType,
} from "@/lib/reports/constants";
import { parseReportId, type BrowseParams } from "@/lib/reports/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createPrivatePhotoSignedUrl } from "@/lib/uploads/storage";

export const BROWSE_PAGE_SIZE = 12;
const PUBLIC_PHOTO_BUCKET = "report-photos-public";

const PUBLIC_REPORT_COLUMNS =
  "id, type, category, title, description, location_code, location_detail, incident_date, status, public_photo_path, has_private_photo, created_at, handover_method";

interface PublicReportRow {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  location_code: string;
  location_detail: string | null;
  incident_date: string;
  status: string;
  public_photo_path: string | null;
  has_private_photo: boolean;
  created_at: string;
  handover_method: string | null;
}

export interface PublicReportItem {
  id: string;
  type: ReportType;
  category: ReportCategory;
  title: string;
  description: string;
  locationCode: LocationCode;
  locationDetail: string | null;
  incidentDate: string;
  status: ReportStatus;
  photoUrl: string | null;
  hasPrivatePhoto: boolean;
  createdAt: string;
  handoverMethod: HandoverMethod | null;
}

export interface PublicReportListResult {
  items: PublicReportItem[];
  hasNextPage: boolean;
  error: string | null;
}

export type PublicReportDetailResult =
  | { status: "ok"; report: PublicReportItem }
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "error"; message: string };

function mapPublicRow(
  row: PublicReportRow,
  getPublicPhotoUrl: (path: string) => string,
): PublicReportItem {
  const safeType: ReportType = row.type === "lost" ? "lost" : "found";
  const safeStatus: ReportStatus = (REPORT_STATUSES as ReadonlyArray<string>).includes(row.status)
    ? (row.status as ReportStatus)
    : "active";
  const safeHandover: HandoverMethod | null =
    row.handover_method === "direct" || row.handover_method === "collection_point"
      ? row.handover_method
      : null;

  const photoUrl =
    !row.has_private_photo && row.public_photo_path && row.public_photo_path.trim().length > 0
      ? getPublicPhotoUrl(row.public_photo_path)
      : null;

  return {
    id: row.id,
    type: safeType,
    category: row.category as ReportCategory,
    title: row.title,
    description: row.description,
    locationCode: row.location_code as LocationCode,
    locationDetail: row.location_detail,
    incidentDate: row.incident_date,
    status: safeStatus,
    photoUrl,
    hasPrivatePhoto: row.has_private_photo,
    createdAt: row.created_at,
    handoverMethod: safeHandover,
  };
}

/**
 * List public reports from public_reports_v with explicit columns, plain textSearch, and page+1 detection.
 */
export async function listPublicReports(params: BrowseParams): Promise<PublicReportListResult> {
  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      items: [],
      hasNextPage: false,
      error: "Listings are temporarily unavailable while configuration is incomplete.",
    };
  }

  const fromIndex = (params.page - 1) * BROWSE_PAGE_SIZE;
  const toIndex = fromIndex + BROWSE_PAGE_SIZE; // Fetch 13 rows to detect next page

  let query = supabase
    .from("public_reports_v")
    .select(PUBLIC_REPORT_COLUMNS)
    .eq("type", params.type);

  if (params.category) {
    query = query.eq("category", params.category);
  }
  if (params.location) {
    query = query.eq("location_code", params.location);
  }
  if (params.from) {
    query = query.gte("incident_date", params.from);
  }
  if (params.q) {
    // Matches the 'english' tsvector configuration on reports.search_vec
    query = query.textSearch("search_vec", params.q, {
      type: "plain",
      config: "english",
    });
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(fromIndex, toIndex);

  if (error || !data) {
    return {
      items: [],
      hasNextPage: false,
      error: "Unable to load reports right now. Please try again shortly.",
    };
  }

  const rows = data as unknown as PublicReportRow[];
  const hasNextPage = rows.length > BROWSE_PAGE_SIZE;
  const sliced = rows.slice(0, BROWSE_PAGE_SIZE);

  const items = sliced.map((row) =>
    mapPublicRow(
      row,
      (path) => supabase.storage.from(PUBLIC_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl,
    ),
  );

  return { items, hasNextPage, error: null };
}

/**
 * Fetch a single public report by UUID from public_reports_v without querying reports directly.
 * Returns status 'invalid' immediately without a database call if id is not a valid UUID.
 */
export async function getPublicReport(id: string): Promise<PublicReportDetailResult> {
  const validId = parseReportId(id);
  if (!validId) {
    return { status: "invalid" };
  }

  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      status: "error",
      message: "Report details are temporarily unavailable.",
    };
  }

  const { data, error } = await supabase
    .from("public_reports_v")
    .select(PUBLIC_REPORT_COLUMNS)
    .eq("id", validId)
    .maybeSingle();

  if (error) {
    return {
      status: "error",
      message: "Unable to load this report right now. Please try again shortly.",
    };
  }

  if (!data) {
    return { status: "not_found" };
  }

  const row = data as unknown as PublicReportRow;
  return {
    status: "ok",
    report: mapPublicRow(
      row,
      (path) => supabase.storage.from(PUBLIC_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl,
    ),
  };
}

/**
 * Fetch up to `limit` most recent public reports of the given type from public_reports_v.
 */
export async function getRecentReports(
  type: ReportType,
  limit = 6,
): Promise<{ items: PublicReportItem[]; error: string | null }> {
  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      items: [],
      error: "Recent listings are temporarily unavailable.",
    };
  }

  const safeLimit = Math.max(1, Math.min(limit, 12));

  const { data, error } = await supabase
    .from("public_reports_v")
    .select(PUBLIC_REPORT_COLUMNS)
    .eq("type", type)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(safeLimit);

  if (error || !data) {
    return {
      items: [],
      error: "Unable to load recent reports right now.",
    };
  }

  const rows = data as unknown as PublicReportRow[];
  const items = rows.map((row) =>
    mapPublicRow(
      row,
      (path) => supabase.storage.from(PUBLIC_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl,
    ),
  );

  return { items, error: null };
}

export interface OwnerPrivateReportDetails {
  privateNotes: string | null;
  handoverNote: string | null;
  privatePhotoUrl: string | null;
}

/**
 * Fetch private report details only after verifying server-side that the signed-in user
 * owns the report. Returns null for anonymous visitors, non-owners, or missing reports.
 */
export async function getOwnerPrivateDetails(
  reportId: string,
): Promise<OwnerPrivateReportDetails | null> {
  const validId = parseReportId(reportId);
  if (!validId) {
    return null;
  }

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return null;
  }

  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return null;
  }

  const { data: ownershipRow, error: ownershipError } = await supabase
    .from("reports")
    .select("id, user_id, has_private_photo")
    .eq("id", validId)
    .maybeSingle();

  if (ownershipError || !ownershipRow || ownershipRow.user_id !== currentUser.id) {
    return null;
  }

  const { data: privateRow, error: privateError } = await supabase
    .from("report_private_details")
    .select("private_notes, handover_note, private_photo_path")
    .eq("report_id", validId)
    .maybeSingle();

  if (privateError) {
    return {
      privateNotes: null,
      handoverNote: null,
      privatePhotoUrl: null,
    };
  }

  let privatePhotoUrl: string | null = null;
  if (ownershipRow.has_private_photo && privateRow?.private_photo_path) {
    privatePhotoUrl = await createPrivatePhotoSignedUrl(validId);
  }

  return {
    privateNotes:
      typeof privateRow?.private_notes === "string" && privateRow.private_notes.length > 0
        ? privateRow.private_notes
        : null,
    handoverNote:
      typeof privateRow?.handover_note === "string" && privateRow.handover_note.length > 0
        ? privateRow.handover_note
        : null,
    privatePhotoUrl,
  };
}

export interface OwnerReportMatchItem {
  id: string;
  counterpartId: string;
  title: string;
  categoryLabel: string;
  locationText: string;
  incidentDate: string;
  confidence: "high" | "possible";
}

/**
 * Fetch high and possible match suggestions for a report owned by the current signed-in user.
 * Reads matches through RLS (matches_select_owner) and counterpart fields from public_reports_v only.
 */
export async function getOwnerReportMatches(
  reportId: string,
  reportType: ReportType,
): Promise<OwnerReportMatchItem[] | null> {
  const validId = parseReportId(reportId);
  if (!validId) {
    return null;
  }

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return null;
  }

  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return null;
  }

  const { data: ownershipRow, error: ownershipError } = await supabase
    .from("reports")
    .select("id, user_id")
    .eq("id", validId)
    .maybeSingle();

  if (ownershipError || !ownershipRow || ownershipRow.user_id !== currentUser.id) {
    return null;
  }

  const ownMatchColumn = reportType === "lost" ? "lost_report_id" : "found_report_id";
  const counterpartColumn =
    reportType === "lost" ? "found_report_id" : "lost_report_id";

  const { data: matchRows, error: matchError } = await supabase
    .from("matches")
    .select("id, lost_report_id, found_report_id, confidence, score")
    .eq(ownMatchColumn, validId)
    .in("confidence", ["high", "possible"])
    .order("score", { ascending: false })
    .limit(10);

  if (matchError || !matchRows || matchRows.length === 0) {
    return [];
  }

  const counterpartIds = Array.from(
    new Set(
      matchRows
        .map((row) =>
          counterpartColumn === "found_report_id"
            ? row.found_report_id
            : row.lost_report_id,
        )
        .filter((value): value is string => typeof value === "string"),
    ),
  );

  if (counterpartIds.length === 0) {
    return [];
  }

  const { data: publicRows, error: publicError } = await supabase
    .from("public_reports_v")
    .select("id, title, category, location_code, location_detail, incident_date")
    .in("id", counterpartIds);

  if (publicError || !publicRows) {
    return [];
  }

  const publicById = new Map<
    string,
    {
      id: string;
      title: string;
      category: ReportCategory;
      location_code: LocationCode;
      location_detail: string | null;
      incident_date: string;
    }
  >();

  for (const row of publicRows) {
    publicById.set(String(row.id), {
      id: String(row.id),
      title: String(row.title),
      category: row.category as ReportCategory,
      location_code: row.location_code as LocationCode,
      location_detail:
        typeof row.location_detail === "string" ? row.location_detail : null,
      incident_date: String(row.incident_date),
    });
  }

  const results: OwnerReportMatchItem[] = [];
  for (const match of matchRows) {
    const counterpartId =
      counterpartColumn === "found_report_id"
        ? String(match.found_report_id)
        : String(match.lost_report_id);
    const counterpart = publicById.get(counterpartId);
    if (!counterpart) {
      continue;
    }

    const baseLoc = getLocationLabel(counterpart.location_code);
    const locationText =
      counterpart.location_detail && counterpart.location_detail.trim().length > 0
        ? `${baseLoc} — ${counterpart.location_detail}`
        : baseLoc;

    results.push({
      id: String(match.id),
      counterpartId,
      title: counterpart.title,
      categoryLabel: getCategoryLabel(counterpart.category),
      locationText,
      incidentDate: counterpart.incident_date,
      confidence: match.confidence === "high" ? "high" : "possible",
    });
  }

  return results;
}

export interface DashboardReportItem {
  id: string;
  title: string;
  type: ReportType;
  status: ReportStatus;
  createdAt: string;
}

/**
 * Fetch reports created by the active user using their cookie-based server client (RLS: reports_select_own).
 */
export async function getUserDashboardReports(): Promise<{
  items: DashboardReportItem[];
  error: string | null;
}> {
  const user = await requireActiveUser();
  await connection();

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      items: [],
      error: "Unable to load your reports right now.",
    };
  }

  const { data, error } = await supabase
    .from("reports")
    .select("id, title, type, status, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !data) {
    return {
      items: [],
      error: "Unable to load your reports right now.",
    };
  }

  const validStatusSet = new Set<string>(REPORT_STATUSES);

  const items: DashboardReportItem[] = data.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    type: row.type === "lost" ? "lost" : "found",
    status:
      typeof row.status === "string" && validStatusSet.has(row.status)
        ? (row.status as ReportStatus)
        : "active",
    createdAt: String(row.created_at),
  }));

  return { items, error: null };
}
