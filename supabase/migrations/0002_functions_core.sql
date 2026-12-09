-- Purpose: Core SECURITY DEFINER helpers (is_admin, consume_rate_limit, write_audit_log, expire_stale_reports), protected-column triggers, hourly insert throttle triggers, and low-level report/claim transition triggers.
-- Run order: 2 of 6 (run after 0001_schema.sql and before 0003_functions_rpcs.sql).
--
-- Status Transition -> Implementing Function/Trigger Mapping (across 0002 + 0003):
--   1. report: (new) -> active                        -> public.trg_reports_before_insert (with RLS WITH CHECK)
--   2. report: active -> matched                      -> public.mark_report_matched(p_report_id)
--   3. report: active | matched -> claim_pending      -> public.trg_claims_after_insert()
--   4. report: claim_pending -> active                -> public.sync_report_claim_pending_status(p_report_id)
--   5. report: active | matched | claim_pending -> resolved -> public.resolve_report_by_owner(p_report_id)
--   6. report: active | matched -> expired            -> public.expire_stale_reports()
--   7. report: active | matched | claim_pending -> rejected -> public.admin_moderate_report(p_report_id, p_new_status, p_reason)
--   8. claim:  (new) -> pending                       -> public.trg_claims_before_insert (with RLS WITH CHECK)
--   9. claim:  pending -> accepted                    -> public.review_claim_by_owner(...) / public.admin_moderate_claim(...) via public._apply_claim_decision(...)
--  10. claim:  pending -> rejected                    -> public.review_claim_by_owner(...) / auto-reject on accept / public.admin_moderate_claim(...) via public._apply_claim_decision(...)
--  11. claim:  pending -> withdrawn                   -> public.withdraw_claim_by_claimant(p_claim_id)

-- 1. Admin check (SECURITY DEFINER STABLE avoids infinite RLS recursion on public.profiles)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND p.account_status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 2. Atomic Postgres rate limiter + opportunistic purge of stale rows (> 1 day)
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_window interval;
  v_count integer;
  v_window_start timestamptz;
BEGIN
  IF p_key IS NULL OR pg_catalog.char_length(p_key) = 0 OR p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate-limit parameters';
  END IF;

  v_window := (p_window_seconds::text || ' seconds')::interval;

  DELETE FROM public.rate_limits
  WHERE window_start < v_now - interval '1 day';

  INSERT INTO public.rate_limits (key, count, window_start)
  VALUES (p_key, 1, v_now)
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN public.rate_limits.window_start + v_window <= v_now THEN 1
          ELSE public.rate_limits.count + 1
        END,
        window_start = CASE
          WHEN public.rate_limits.window_start + v_window <= v_now THEN v_now
          ELSE public.rate_limits.window_start
        END
  RETURNING public.rate_limits.count, public.rate_limits.window_start
  INTO v_count, v_window_start;

  allowed := v_count <= p_limit;
  remaining := GREATEST(0, p_limit - v_count);
  reset_at := v_window_start + v_window;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- 3. Audit log writer (called only by server/admin SECURITY DEFINER functions or service_role)
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_actor_id uuid,
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.audit_log (actor_id, action, target_type, target_id, metadata)
  VALUES (p_actor_id, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_audit_log(uuid, text, text, uuid, jsonb) TO service_role;

-- 4. Lazy 60-day report expiration (no cron)
CREATE OR REPLACE FUNCTION public.expire_stale_reports()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);

  UPDATE public.reports
  SET status = 'expired'
  WHERE status IN ('active', 'matched')
    AND created_at < pg_catalog.now() - interval '60 days';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_reports() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_stale_reports() TO authenticated, service_role;

-- 5. Protected-column BEFORE UPDATE triggers
CREATE OR REPLACE FUNCTION public.trg_protect_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Profile role can only be changed via manual SQL administration'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
    IF pg_catalog.current_setting('app.allow_admin_profile_update', true) <> 'on'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Profile account_status can only be changed via admin moderation'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_columns ON public.profiles;
CREATE TRIGGER trg_profiles_protect_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_protect_profile_columns();

CREATE OR REPLACE FUNCTION public.trg_protect_report_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'reports.user_id is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF pg_catalog.current_setting('app.allow_status_transition', true) <> 'on'
       AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
      RAISE EXCEPTION 'Direct updates to reports.status are prohibited'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_protect_columns ON public.reports;
CREATE TRIGGER trg_reports_protect_columns
  BEFORE UPDATE ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_protect_report_columns();

CREATE OR REPLACE FUNCTION public.trg_protect_claim_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.report_id IS DISTINCT FROM OLD.report_id OR NEW.claimant_id IS DISTINCT FROM OLD.claimant_id THEN
    RAISE EXCEPTION 'Claim ownership and target report are immutable' USING ERRCODE = '42501';
  END IF;

  IF (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.handover_note_snapshot IS DISTINCT FROM OLD.handover_note_snapshot
    OR NEW.reviewer_note IS DISTINCT FROM OLD.reviewer_note
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
  ) THEN
    IF pg_catalog.current_setting('app.allow_status_transition', true) <> 'on'
       AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
      RAISE EXCEPTION 'Direct updates to claim review/status columns are prohibited'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_claims_protect_columns ON public.claims;
CREATE TRIGGER trg_claims_protect_columns
  BEFORE UPDATE ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_protect_claim_columns();

-- 6. Hourly DB insert throttle + insert-transition guards (backstop against direct REST API inserts)
CREATE OR REPLACE FUNCTION public.trg_enforce_hourly_insert_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_limit integer := TG_ARGV[0]::integer;
  v_allowed boolean;
BEGIN
  IF TG_TABLE_NAME = 'reports' THEN
    v_user_id := NEW.user_id;
  ELSIF TG_TABLE_NAME = 'claims' THEN
    v_user_id := NEW.claimant_id;
  ELSIF TG_TABLE_NAME = 'flags' THEN
    v_user_id := NEW.reporter_id;
  ELSE
    RAISE EXCEPTION 'Unsupported table for insert throttle: %', TG_TABLE_NAME;
  END IF;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Missing user identifier for insert throttle';
  END IF;

  SELECT r.allowed INTO v_allowed
  FROM public.consume_rate_limit(
    'db_insert:' || TG_TABLE_NAME || ':' || v_user_id::text,
    v_limit,
    3600
  ) AS r;

  IF NOT coalesce(v_allowed, false) THEN
    RAISE EXCEPTION 'Hourly insert limit (%) exceeded for %', v_limit, TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_enforce_hourly_insert_limit() FROM PUBLIC, anon, authenticated;

-- 7. Transition #1 (report: new -> active) and #8 (claim: new -> pending) insert triggers
CREATE OR REPLACE FUNCTION public.trg_reports_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'active' THEN
    RAISE EXCEPTION 'New reports must start in active status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_01_before_insert ON public.reports;
CREATE TRIGGER trg_reports_01_before_insert
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_reports_before_insert();

DROP TRIGGER IF EXISTS trg_reports_02_hourly_limit ON public.reports;
CREATE TRIGGER trg_reports_02_hourly_limit
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_hourly_insert_limit('10');

CREATE OR REPLACE FUNCTION public.trg_claims_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'pending' OR NEW.handover_note_snapshot IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
    RAISE EXCEPTION 'New claims must start pending without review metadata' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_claims_01_before_insert ON public.claims;
CREATE TRIGGER trg_claims_01_before_insert
  BEFORE INSERT ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_claims_before_insert();

DROP TRIGGER IF EXISTS trg_claims_02_hourly_limit ON public.claims;
CREATE TRIGGER trg_claims_02_hourly_limit
  BEFORE INSERT ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_hourly_insert_limit('10');

DROP TRIGGER IF EXISTS trg_flags_01_hourly_limit ON public.flags;
CREATE TRIGGER trg_flags_01_hourly_limit
  BEFORE INSERT ON public.flags
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_hourly_insert_limit('15');

-- 8. Transition #3: report (active | matched -> claim_pending) on claim insert
CREATE OR REPLACE FUNCTION public.trg_claims_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'pending' THEN
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
    UPDATE public.reports
    SET status = 'claim_pending'
    WHERE id = NEW.report_id
      AND status IN ('active', 'matched');
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_claims_after_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_claims_after_insert ON public.claims;
CREATE TRIGGER trg_claims_after_insert
  AFTER INSERT ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_claims_after_insert();

-- 9. Transition #4: report (claim_pending -> active) only when no pending AND no accepted claims remain
CREATE OR REPLACE FUNCTION public.sync_report_claim_pending_status(p_report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_has_open_or_accepted boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.claims c
    WHERE c.report_id = p_report_id
      AND c.status IN ('pending', 'accepted')
  )
  INTO v_has_open_or_accepted;

  IF NOT v_has_open_or_accepted THEN
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
    UPDATE public.reports
    SET status = 'active'
    WHERE id = p_report_id
      AND status = 'claim_pending';
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_report_claim_pending_status(uuid) FROM PUBLIC, anon, authenticated;

-- 10. Transition #2: report (active -> matched) for matching engine (service_role only)
CREATE OR REPLACE FUNCTION public.mark_report_matched(p_report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
  UPDATE public.reports
  SET status = 'matched'
  WHERE id = p_report_id
    AND status = 'active';
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_report_matched(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_report_matched(uuid) TO service_role;
