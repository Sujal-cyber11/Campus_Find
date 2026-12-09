-- Purpose: Enable RLS on all 9 tables, tighten table/column grants, define all RLS policies, and create public_reports_v (security_invoker = true).
-- Run order: 5 of 6 (run after 0004_functions_admin.sql and before 0006_storage.sql).

-- 1. Enable RLS (deny-by-default) on all 9 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- 2. Tighten default grants for anon and authenticated
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- profiles: owner can read own row and update display_name only
GRANT SELECT, UPDATE (display_name) ON public.profiles TO authenticated;

-- reports: anon sees explicit public columns only (user_id revoked); authenticated cannot update status or user_id directly
GRANT SELECT (
  id, type, category, title, description, location_code, location_detail,
  incident_date, status, public_photo_path, has_private_photo, search_vec, created_at, updated_at
) ON public.reports TO anon;
GRANT SELECT, INSERT, DELETE ON public.reports TO authenticated;
GRANT UPDATE (
  title, description, category, location_code, location_detail,
  incident_date, public_photo_path, has_private_photo
) ON public.reports TO authenticated;

-- report_private_details: authenticated owner/admin via RLS only (cascade delete)
GRANT SELECT, INSERT, UPDATE ON public.report_private_details TO authenticated;

-- claims: direct UPDATE/DELETE revoked; status transitions happen via SECURITY DEFINER RPCs
GRANT SELECT, INSERT ON public.claims TO authenticated;

-- matches: read-only for report owners and admins; inserts by service_role only
GRANT SELECT ON public.matches TO authenticated;

-- notifications: read, mark is_read, or delete own rows; inserts by service_role only
GRANT SELECT, UPDATE (is_read), DELETE ON public.notifications TO authenticated;

-- flags: reporters can read/insert own flags; moderation updates via admin_moderate_flag RPC
GRANT SELECT, INSERT ON public.flags TO authenticated;

-- audit_log: admin read-only; inserts via write_audit_log SECURITY DEFINER only
GRANT SELECT ON public.audit_log TO authenticated;

-- 3. RLS Policies: profiles
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_select_admin ON public.profiles;
CREATE POLICY profiles_select_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. RLS Policies: reports (anon/other policy embeds active statuses & 60-day expiry window)
DROP POLICY IF EXISTS reports_select_public ON public.reports;
CREATE POLICY reports_select_public ON public.reports
  FOR SELECT TO anon, authenticated
  USING (
    status IN ('active', 'matched', 'claim_pending', 'resolved')
    AND created_at >= pg_catalog.now() - interval '60 days'
  );

DROP POLICY IF EXISTS reports_select_own ON public.reports;
CREATE POLICY reports_select_own ON public.reports
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS reports_select_admin ON public.reports;
CREATE POLICY reports_select_admin ON public.reports
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS reports_insert_own_active ON public.reports;
CREATE POLICY reports_insert_own_active ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'active'
    AND (public_photo_path IS NULL OR public_photo_path LIKE auth.uid()::text || '/%')
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  );

DROP POLICY IF EXISTS reports_update_own ON public.reports;
CREATE POLICY reports_update_own ON public.reports
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (public_photo_path IS NULL OR public_photo_path LIKE auth.uid()::text || '/%')
  );

DROP POLICY IF EXISTS reports_update_admin ON public.reports;
CREATE POLICY reports_update_admin ON public.reports
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reports_delete_own ON public.reports;
CREATE POLICY reports_delete_own ON public.reports
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS reports_delete_admin ON public.reports;
CREATE POLICY reports_delete_admin ON public.reports
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 5. RLS Policies: report_private_details
DROP POLICY IF EXISTS private_details_select_own ON public.report_private_details;
CREATE POLICY private_details_select_own ON public.report_private_details
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS private_details_select_admin ON public.report_private_details;
CREATE POLICY private_details_select_admin ON public.report_private_details
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS private_details_insert_own ON public.report_private_details;
CREATE POLICY private_details_insert_own ON public.report_private_details
  FOR INSERT TO authenticated
  WITH CHECK (
    (private_photo_path IS NULL OR private_photo_path LIKE auth.uid()::text || '/%')
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS private_details_update_own ON public.report_private_details;
CREATE POLICY private_details_update_own ON public.report_private_details
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  )
  WITH CHECK (
    (private_photo_path IS NULL OR private_photo_path LIKE auth.uid()::text || '/%')
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS private_details_update_admin ON public.report_private_details;
CREATE POLICY private_details_update_admin ON public.report_private_details
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS private_details_delete_admin ON public.report_private_details;
CREATE POLICY private_details_delete_admin ON public.report_private_details
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 6. RLS Policies: claims
DROP POLICY IF EXISTS claims_select_claimant ON public.claims;
CREATE POLICY claims_select_claimant ON public.claims
  FOR SELECT TO authenticated
  USING (auth.uid() = claimant_id);

DROP POLICY IF EXISTS claims_select_report_owner ON public.claims;
CREATE POLICY claims_select_report_owner ON public.claims
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS claims_select_admin ON public.claims;
CREATE POLICY claims_select_admin ON public.claims
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS claims_insert_claimant ON public.claims;
CREATE POLICY claims_insert_claimant ON public.claims
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = claimant_id
    AND status = 'pending'
    AND handover_note_snapshot IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id
        AND r.user_id <> auth.uid()
        AND r.type = 'found'
        AND r.status IN ('active', 'matched', 'claim_pending')
    )
  );

DROP POLICY IF EXISTS claims_update_withdraw_claimant ON public.claims;
CREATE POLICY claims_update_withdraw_claimant ON public.claims
  FOR UPDATE TO authenticated
  USING (auth.uid() = claimant_id AND status = 'pending')
  WITH CHECK (auth.uid() = claimant_id AND status = 'withdrawn');

DROP POLICY IF EXISTS claims_update_review_owner ON public.claims;
CREATE POLICY claims_update_review_owner ON public.claims
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS claims_update_admin ON public.claims;
CREATE POLICY claims_update_admin ON public.claims
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS claims_delete_admin ON public.claims;
CREATE POLICY claims_delete_admin ON public.claims
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 7. RLS Policies: matches
DROP POLICY IF EXISTS matches_select_owner ON public.matches;
CREATE POLICY matches_select_owner ON public.matches
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE (r.id = lost_report_id OR r.id = found_report_id)
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS matches_select_admin ON public.matches;
CREATE POLICY matches_select_admin ON public.matches
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS matches_delete_admin ON public.matches;
CREATE POLICY matches_delete_admin ON public.matches
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 8. RLS Policies: notifications
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_select_admin ON public.notifications;
CREATE POLICY notifications_select_admin ON public.notifications
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_delete_own ON public.notifications;
CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 9. RLS Policies: flags
DROP POLICY IF EXISTS flags_select_own ON public.flags;
CREATE POLICY flags_select_own ON public.flags
  FOR SELECT TO authenticated
  USING (auth.uid() = reporter_id);

DROP POLICY IF EXISTS flags_select_admin ON public.flags;
CREATE POLICY flags_select_admin ON public.flags
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS flags_insert_own ON public.flags;
CREATE POLICY flags_insert_own ON public.flags
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND status = 'open'
    AND resolved_by IS NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.user_id <> auth.uid()
    )
  );

DROP POLICY IF EXISTS flags_update_admin ON public.flags;
CREATE POLICY flags_update_admin ON public.flags
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS flags_delete_admin ON public.flags;
CREATE POLICY flags_delete_admin ON public.flags
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 10. RLS Policies: rate_limits (deny all direct client access; RPC only)
-- Intentionally no permissive policies on public.rate_limits.

-- 11. RLS Policies: audit_log (admin read-only; inserts via write_audit_log SECURITY DEFINER only)
DROP POLICY IF EXISTS audit_log_select_admin ON public.audit_log;
CREATE POLICY audit_log_select_admin ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 12. Public View: explicit public columns only (including search_vec), security_invoker = true, lazy 60-day filter
CREATE OR REPLACE VIEW public.public_reports_v
WITH (security_invoker = true) AS
SELECT
  id,
  type,
  category,
  title,
  description,
  location_code,
  location_detail,
  incident_date,
  status,
  public_photo_path,
  has_private_photo,
  search_vec,
  created_at
FROM public.reports
WHERE status IN ('active', 'matched', 'claim_pending', 'resolved')
  AND created_at >= pg_catalog.now() - interval '60 days';

REVOKE ALL ON public.public_reports_v FROM PUBLIC;
GRANT SELECT ON public.public_reports_v TO anon, authenticated;
