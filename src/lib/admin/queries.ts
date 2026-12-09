import "server-only";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AdminCounts {
  totalReports: number;
  activeReports: number;
  pendingReports: number;
  openFlags: number;
  pendingClaims: number;
}

export interface AdminOpenFlagItem {
  id: string;
  reportId: string;
  reportTitle: string;
  reportStatus: string;
  reason: string;
  details: string | null;
  createdAt: string;
}

export interface AdminUserItem {
  id: string;
  displayName: string;
  role: "user" | "admin";
  accountStatus: "active" | "suspended";
  createdAt: string;
  isSelf: boolean;
}

export interface AdminOverviewData {
  adminDisplayName: string;
  counts: AdminCounts;
  openFlags: AdminOpenFlagItem[];
  recentUsers: AdminUserItem[];
  error: string | null;
}

/**
 * Load admin overview counts, open flags, and recent users.
 * Verifies admin status in DB via requireAdmin() and queries through RLS (is_admin()).
 */
export async function getAdminOverview(): Promise<AdminOverviewData> {
  const admin = await requireAdmin();
  await connection();

  const emptyCounts: AdminCounts = {
    totalReports: 0,
    activeReports: 0,
    pendingReports: 0,
    openFlags: 0,
    pendingClaims: 0,
  };

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      adminDisplayName: admin.displayName,
      counts: emptyCounts,
      openFlags: [],
      recentUsers: [],
      error: "Admin data is temporarily unavailable.",
    };
  }

  const [
    totalRes,
    activeRes,
    pendingRes,
    openFlagsCountRes,
    pendingClaimsRes,
    flagsRes,
    usersRes,
  ] = await Promise.all([
    supabase.from("reports").select("id", { count: "exact", head: true }),
    supabase
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    supabase
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("flags")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    supabase
      .from("claims")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("flags")
      .select("id, report_id, reason, details, created_at")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("profiles")
      .select("id, display_name, role, account_status, created_at")
      .order("created_at", { ascending: false })
      .limit(25),
  ]);

  const counts: AdminCounts = {
    totalReports: totalRes.count ?? 0,
    activeReports: activeRes.count ?? 0,
    pendingReports: pendingRes.count ?? 0,
    openFlags: openFlagsCountRes.count ?? 0,
    pendingClaims: pendingClaimsRes.count ?? 0,
  };

  const flagRows = Array.isArray(flagsRes.data) ? flagsRes.data : [];
  const flaggedReportIds = Array.from(
    new Set(flagRows.map((row) => String(row.report_id))),
  );

  const reportInfoById = new Map<string, { title: string; status: string }>();
  if (flaggedReportIds.length > 0) {
    const { data: reportRows } = await supabase
      .from("reports")
      .select("id, title, status")
      .in("id", flaggedReportIds);

    if (Array.isArray(reportRows)) {
      for (const report of reportRows) {
        reportInfoById.set(String(report.id), {
          title: String(report.title),
          status: String(report.status),
        });
      }
    }
  }

  const openFlags: AdminOpenFlagItem[] = flagRows.map((row) => {
    const reportId = String(row.report_id);
    const reportInfo = reportInfoById.get(reportId);
    return {
      id: String(row.id),
      reportId,
      reportTitle: reportInfo?.title ?? "Flagged report",
      reportStatus: reportInfo?.status ?? "unknown",
      reason: String(row.reason),
      details:
        typeof row.details === "string" && row.details.length > 0
          ? row.details
          : null,
      createdAt: String(row.created_at),
    };
  });

  const userRows = Array.isArray(usersRes.data) ? usersRes.data : [];
  const recentUsers: AdminUserItem[] = userRows.map((row) => {
    const id = String(row.id);
    return {
      id,
      displayName:
        typeof row.display_name === "string" ? row.display_name : "Student",
      role: row.role === "admin" ? "admin" : "user",
      accountStatus:
        row.account_status === "suspended" ? "suspended" : "active",
      createdAt: String(row.created_at),
      isSelf: id === admin.id,
    };
  });

  const anyError =
    totalRes.error || flagsRes.error || usersRes.error
      ? "Some admin metrics could not be loaded."
      : null;

  return {
    adminDisplayName: admin.displayName,
    counts,
    openFlags,
    recentUsers,
    error: anyError,
  };
}
