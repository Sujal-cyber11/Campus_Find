-- Purpose: Admin-only SECURITY DEFINER moderation RPCs (every function verifies is_admin() and records an immutable audit_log entry).
-- Run order: 4 of 6 (run after 0003_functions_rpcs.sql and before 0005_rls.sql).

CREATE OR REPLACE FUNCTION public.admin_moderate_report(
  p_report_id uuid,
  p_new_status text,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old_status text;
  v_reason text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_new_status NOT IN ('rejected', 'active') THEN
    RAISE EXCEPTION 'Unsupported admin report status: %', p_new_status USING ERRCODE = '22023';
  END IF;

  v_reason := pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 300);

  SELECT r.status INTO v_old_status
  FROM public.reports r
  WHERE r.id = p_report_id
  FOR UPDATE;

  IF v_old_status IS NULL THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
  UPDATE public.reports
  SET status = p_new_status
  WHERE id = p_report_id;
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);

  PERFORM public.write_audit_log(
    v_uid,
    'moderate_report',
    'report',
    p_report_id,
    pg_catalog.jsonb_build_object('from', v_old_status, 'to', p_new_status, 'reason', v_reason)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_report(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_moderate_claim(
  p_claim_id uuid,
  p_decision text,
  p_reason text
)
RETURNS TABLE (rejected_claim_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_claim public.claims%ROWTYPE;
  v_reason text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision: %', p_decision USING ERRCODE = '22023';
  END IF;

  v_reason := pg_catalog.left(NULLIF(pg_catalog.btrim(coalesce(p_reason, '')), ''), 300);

  SELECT c.* INTO v_claim
  FROM public.claims c
  WHERE c.id = p_claim_id
  FOR UPDATE;

  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_claim.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending claims can be moderated' USING ERRCODE = 'P0001';
  END IF;

  rejected_claim_ids := public._apply_claim_decision(v_claim, p_decision, v_reason);

  PERFORM public.write_audit_log(
    v_uid,
    'moderate_claim',
    'claim',
    p_claim_id,
    pg_catalog.jsonb_build_object('decision', p_decision, 'reason', coalesce(v_reason, ''))
  );

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_claim(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_claim(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_moderate_flag(
  p_flag_id uuid,
  p_status text,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old_status text;
  v_notes text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('dismissed', 'actioned') THEN
    RAISE EXCEPTION 'Invalid flag status: %', p_status USING ERRCODE = '22023';
  END IF;

  v_notes := pg_catalog.left(pg_catalog.btrim(coalesce(p_notes, '')), 300);

  SELECT f.status INTO v_old_status
  FROM public.flags f
  WHERE f.id = p_flag_id
  FOR UPDATE;

  IF v_old_status IS NULL THEN
    RAISE EXCEPTION 'Flag not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.flags
  SET status = p_status,
      resolved_by = v_uid
  WHERE id = p_flag_id;

  PERFORM public.write_audit_log(
    v_uid,
    'moderate_flag',
    'flag',
    p_flag_id,
    pg_catalog.jsonb_build_object('from', v_old_status, 'to', p_status, 'notes', v_notes)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_flag(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_flag(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_account_status(
  p_user_id uuid,
  p_account_status text,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old_status text;
  v_reason text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id = v_uid THEN
    RAISE EXCEPTION 'Admins cannot change their own account_status' USING ERRCODE = '42501';
  END IF;

  IF p_account_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'Invalid account_status: %', p_account_status USING ERRCODE = '22023';
  END IF;

  v_reason := pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 300);

  SELECT p.account_status INTO v_old_status
  FROM public.profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  IF v_old_status IS NULL THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_admin_profile_update', 'on', true);
  UPDATE public.profiles
  SET account_status = p_account_status
  WHERE id = p_user_id;
  PERFORM pg_catalog.set_config('app.allow_admin_profile_update', 'off', true);

  PERFORM public.write_audit_log(
    v_uid,
    'set_account_status',
    'profile',
    p_user_id,
    pg_catalog.jsonb_build_object('from', v_old_status, 'to', p_account_status, 'reason', v_reason)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_account_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_account_status(uuid, text, text) TO authenticated;
