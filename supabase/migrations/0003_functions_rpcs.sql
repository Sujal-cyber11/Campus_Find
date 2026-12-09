-- Purpose: Authenticated user SECURITY DEFINER RPCs (report resolution, claim review/withdraw, and privacy-scoped finder/claimant reads).
-- Run order: 3 of 6 (run after 0002_functions_core.sql and before 0004_functions_admin.sql).

-- Internal shared helper for claim accept/reject (revoked from all client roles)
CREATE OR REPLACE FUNCTION public._apply_claim_decision(
  p_claim public.claims,
  p_decision text,
  p_reviewer_note text
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_handover text;
  v_auto_rejected uuid[];
BEGIN
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);

  IF p_decision = 'accepted' THEN
    SELECT d.handover_note
    INTO v_handover
    FROM public.report_private_details d
    WHERE d.report_id = p_claim.report_id;

    UPDATE public.claims
    SET status = 'accepted',
        handover_note_snapshot = v_handover,
        reviewer_note = p_reviewer_note,
        reviewed_at = pg_catalog.now()
    WHERE id = p_claim.id;

    WITH updated_others AS (
      UPDATE public.claims
      SET status = 'rejected',
          reviewer_note = coalesce(reviewer_note, 'Another claim was accepted for this item.'),
          reviewed_at = pg_catalog.now()
      WHERE report_id = p_claim.report_id
        AND id <> p_claim.id
        AND status = 'pending'
      RETURNING id
    )
    SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
    INTO v_auto_rejected
    FROM updated_others;

    -- Report remains in claim_pending until owner explicitly resolves after handover
    UPDATE public.reports
    SET status = 'claim_pending'
    WHERE id = p_claim.report_id
      AND status IN ('active', 'matched');
  ELSE
    UPDATE public.claims
    SET status = 'rejected',
        reviewer_note = p_reviewer_note,
        reviewed_at = pg_catalog.now()
    WHERE id = p_claim.id;

    v_auto_rejected := ARRAY[]::uuid[];
    PERFORM public.sync_report_claim_pending_status(p_claim.report_id);
  END IF;

  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
  RETURN coalesce(v_auto_rejected, ARRAY[]::uuid[]);
END;
$$;

REVOKE ALL ON FUNCTION public._apply_claim_decision(public.claims, text, text) FROM PUBLIC, anon, authenticated;

-- 1. Transition #5: report (active | matched | claim_pending -> resolved) by owner
CREATE OR REPLACE FUNCTION public.resolve_report_by_owner(p_report_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT r.user_id, r.status
  INTO v_owner, v_status
  FROM public.reports r
  WHERE r.id = p_report_id
  FOR UPDATE;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_owner <> v_uid THEN
    RAISE EXCEPTION 'Only the report owner can resolve this report' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('active', 'matched', 'claim_pending') THEN
    RAISE EXCEPTION 'Report cannot be resolved from status %', v_status USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
  UPDATE public.reports
  SET status = 'resolved'
  WHERE id = p_report_id;
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_report_by_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_report_by_owner(uuid) TO authenticated;

-- 2. Transitions #9 & #10: claim (pending -> accepted | rejected) by found-report owner
CREATE OR REPLACE FUNCTION public.review_claim_by_owner(
  p_claim_id uuid,
  p_decision text,
  p_reviewer_note text DEFAULT NULL
)
RETURNS TABLE (rejected_claim_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_claim public.claims%ROWTYPE;
  v_report_owner uuid;
  v_report_type text;
  v_report_status text;
  v_note text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Invalid claim decision: %', p_decision USING ERRCODE = '22023';
  END IF;

  v_note := pg_catalog.left(NULLIF(pg_catalog.btrim(coalesce(p_reviewer_note, '')), ''), 300);

  SELECT c.* INTO v_claim
  FROM public.claims c
  WHERE c.id = p_claim_id
  FOR UPDATE;

  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT r.user_id, r.type, r.status
  INTO v_report_owner, v_report_type, v_report_status
  FROM public.reports r
  WHERE r.id = v_claim.report_id
  FOR UPDATE;

  IF v_report_owner <> v_uid THEN
    RAISE EXCEPTION 'Only the report owner can review claims on this report' USING ERRCODE = '42501';
  END IF;

  IF v_report_type <> 'found' THEN
    RAISE EXCEPTION 'Claims can only be reviewed on found reports' USING ERRCODE = 'P0001';
  END IF;

  IF v_report_status IN ('resolved', 'expired', 'rejected') THEN
    RAISE EXCEPTION 'Report is closed for claim review (%)', v_report_status USING ERRCODE = 'P0001';
  END IF;

  IF v_claim.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending claims can be reviewed' USING ERRCODE = 'P0001';
  END IF;

  rejected_claim_ids := public._apply_claim_decision(v_claim, p_decision, v_note);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.review_claim_by_owner(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_claim_by_owner(uuid, text, text) TO authenticated;

-- 3. Transition #11: claim (pending -> withdrawn) by claimant
CREATE OR REPLACE FUNCTION public.withdraw_claim_by_claimant(p_claim_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_claim public.claims%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.* INTO v_claim
  FROM public.claims c
  WHERE c.id = p_claim_id
  FOR UPDATE;

  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_claim.claimant_id <> v_uid THEN
    RAISE EXCEPTION 'Only the claimant can withdraw this claim' USING ERRCODE = '42501';
  END IF;

  IF v_claim.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending claims can be withdrawn' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
  UPDATE public.claims
  SET status = 'withdrawn',
      reviewed_at = pg_catalog.now()
  WHERE id = p_claim_id;
  PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);

  PERFORM public.sync_report_claim_pending_status(v_claim.report_id);
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_claim_by_claimant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_claim_by_claimant(uuid) TO authenticated;

-- 4. Privacy-scoped RPCs for claimant display names & accepted handover context (no service_role needed)
CREATE OR REPLACE FUNCTION public.get_claims_for_owned_report(p_report_id uuid)
RETURNS TABLE (
  claim_id uuid,
  report_id uuid,
  claimant_id uuid,
  claimant_display_name text,
  evidence_text text,
  status text,
  reviewer_note text,
  created_at timestamptz,
  reviewed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT r.user_id INTO v_owner
  FROM public.reports r
  WHERE r.id = p_report_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_owner <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.report_id,
    c.claimant_id,
    p.display_name,
    c.evidence_text,
    c.status,
    c.reviewer_note,
    c.created_at,
    c.reviewed_at
  FROM public.claims c
  JOIN public.profiles p ON p.id = c.claimant_id
  WHERE c.report_id = p_report_id
  ORDER BY c.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_claims_for_owned_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_claims_for_owned_report(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_accepted_claim_handover(p_claim_id uuid)
RETURNS TABLE (
  claim_id uuid,
  report_id uuid,
  report_title text,
  location_code text,
  location_detail text,
  handover_note text,
  finder_display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_claim public.claims%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.* INTO v_claim
  FROM public.claims c
  WHERE c.id = p_claim_id;

  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim not found' USING ERRCODE = 'P0002';
  END IF;

  IF (v_claim.claimant_id <> v_uid AND NOT public.is_admin()) OR v_claim.status <> 'accepted' THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    r.id,
    r.title,
    r.location_code,
    r.location_detail,
    c.handover_note_snapshot,
    p.display_name
  FROM public.claims c
  JOIN public.reports r ON r.id = c.report_id
  JOIN public.profiles p ON p.id = r.user_id
  WHERE c.id = p_claim_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_accepted_claim_handover(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_accepted_claim_handover(uuid) TO authenticated;

