-- Purpose: Add targeted partial indexes on public.reports matching public browse, homepage recent listings, and expiry/matching queries.
-- Run order: 9 of 9 (run after 0008_oauth_display_name.sql and before supabase/tests/rls_isolation.sql).

-- Serves getRecentReports() and unfiltered listPublicReports() on public_reports_v ordered by (created_at DESC, id DESC)
CREATE INDEX IF NOT EXISTS idx_reports_public_type_recent
  ON public.reports (type, created_at DESC, id DESC)
  WHERE status IN ('active', 'matched', 'claim_pending', 'resolved');

-- Serves listPublicReports() filtered by type + location_code on public_reports_v ordered by (created_at DESC, id DESC)
CREATE INDEX IF NOT EXISTS idx_reports_public_location
  ON public.reports (type, location_code, created_at DESC, id DESC)
  WHERE status IN ('active', 'matched', 'claim_pending', 'resolved');

-- Serves listPublicReports() filtered by type + incident_date >= from on public_reports_v ordered by (created_at DESC, id DESC)
CREATE INDEX IF NOT EXISTS idx_reports_public_incident_date
  ON public.reports (type, incident_date, created_at DESC, id DESC)
  WHERE status IN ('active', 'matched', 'claim_pending', 'resolved');

-- Serves expire_stale_reports() and runMatchingForReport() candidate queries filtering status IN ('active', 'matched') by created_at
CREATE INDEX IF NOT EXISTS idx_reports_expire_match_status_created
  ON public.reports (status, created_at DESC)
  WHERE status IN ('active', 'matched');
