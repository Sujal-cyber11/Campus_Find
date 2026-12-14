-- Purpose: Transactional RLS, privilege, throttle, and transition isolation test suite (rolls back all test state).
-- Run order: Run manually in Supabase SQL Editor AFTER migrations 0001..0006. Safe: wrapped in BEGIN ... ROLLBACK.

BEGIN;

DO $$
DECLARE
  v_user_a        uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b        uuid := '22222222-2222-4222-8222-222222222222';
  v_admin         uuid := '33333333-3333-4333-8333-333333333333';
  v_throttle_user uuid := '44444444-4444-4444-8444-444444444444';

  v_found_a     uuid;
  v_lost_a      uuid;
  v_rejected_a  uuid;
  v_expired_a   uuid;
  v_old_a       uuid;
  v_found_admin uuid;
  v_claim_b     uuid;
  v_claim_admin uuid;

  v_cnt     integer;
  v_blocked boolean;
  v_status  text;
  v_handover_method text;
  v_snap    text;
  v_i       integer;

  v_oauth_full_name uuid := '55555555-5555-4555-8555-555555555551';
  v_oauth_short     uuid := '55555555-5555-4555-8555-555555555552';
  v_oauth_long      uuid := '55555555-5555-4555-8555-555555555553';
  v_oauth_spaces    uuid := '55555555-5555-4555-8555-555555555554';
  v_oauth_admin_try uuid := '55555555-5555-4555-8555-555555555555';
  v_prof_name       text;
  v_prof_role       text;
  v_prof_status     text;
BEGIN
  -- Setup: create 3 ordinary users and 1 admin in auth.users (triggers handle_new_user)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_user_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'test-user-a@example.invalid', '', pg_catalog.now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Test User A"}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_user_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'test-user-b@example.invalid', '', pg_catalog.now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Test User B"}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'test-admin@example.invalid', '', pg_catalog.now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Test Admin"}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_throttle_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'test-throttle@example.invalid', '', pg_catalog.now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Test Throttle User"}'::jsonb,
     pg_catalog.now(), pg_catalog.now());

  -- Promote v_admin via direct SQL (the only permitted admin-promotion path)
  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin;

  -- Seed User A's fixture reports through the real authenticated insert path (5 total, under 10/hr limit)
  SET LOCAL ROLE authenticated;
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);

  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date, public_photo_path, handover_method)
  VALUES (v_user_a, 'found', 'electronics', 'Found Silver Calculator', 'Found a scientific calculator near lab desk.', 'computer_labs', current_date, v_user_a::text || '/r1/photo.jpg', 'direct')
  RETURNING id INTO v_found_a;

  INSERT INTO public.report_private_details (report_id, private_notes, handover_note)
  VALUES (v_found_a, 'Sticker on back says CSE', 'Collect from Block 2 room 204 between 1 and 2 PM.');

  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
  VALUES (v_user_a, 'lost', 'keys', 'Lost Brass Key', 'Lost single brass locker key near parking gate.', 'parking_area', current_date)
  RETURNING id INTO v_lost_a;

  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
  VALUES (v_user_a, 'lost', 'other', 'Rejected Test Report', 'Spam report marked rejected for visibility test.', 'canteen', current_date)
  RETURNING id INTO v_rejected_a;

  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
  VALUES (v_user_a, 'lost', 'other', 'Expired Test Report', 'Old report marked expired for visibility test.', 'canteen', current_date)
  RETURNING id INTO v_expired_a;

  -- Reject v_rejected_a through the real admin moderation RPC
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  PERFORM public.admin_moderate_report(v_rejected_a, 'rejected', 'Test rejected fixture');

  -- Backdate v_expired_a as postgres, then transition it to 'expired' via expire_stale_reports()
  RESET ROLE;
  UPDATE public.reports
  SET created_at = pg_catalog.now() - interval '62 days'
  WHERE id = v_expired_a;

  SET LOCAL ROLE authenticated;
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  PERFORM public.expire_stale_reports();

  -- Insert v_old_a normally as 'active', then backdate created_at (>60 days) as postgres while keeping status = 'active'
  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
  VALUES (v_user_a, 'lost', 'other', 'Aged Active Report', 'Active report older than 60 days should be hidden.', 'canteen', current_date - 65)
  RETURNING id INTO v_old_a;

  RESET ROLE;
  -- Note: no trigger blocks created_at updates; reset role so owner RLS does not filter and timestamp backdates cleanly.
  UPDATE public.reports
  SET created_at = pg_catalog.now() - interval '61 days'
  WHERE id = v_old_a;

  -- Seed match & notification (server-only inserts; postgres role simulates service_role setup)
  INSERT INTO public.matches (lost_report_id, found_report_id, score, confidence, signal_breakdown)
  VALUES (v_lost_a, v_found_a, 65, 'possible', '{"category":0}'::jsonb);

  INSERT INTO public.notifications (user_id, kind, title, body)
  VALUES (v_user_a, 'match_found', 'Match found', 'Potential match detected.');

  -- ============================================================================
  -- CHECK 1: Selecting from profiles as normal user does not recurse or error
  -- ============================================================================
  SET LOCAL ROLE authenticated;
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);

  SELECT pg_catalog.count(*) INTO v_cnt FROM public.profiles;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: user_a expected 1 profile row, got %', v_cnt;
  END IF;
  RAISE NOTICE 'PASS: profiles select as normal user does not recurse and returns own profile';

  -- ============================================================================
  -- CHECK 2: anon cannot read private tables or audit_log
  -- ============================================================================
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}'::text, true);

  FOREACH v_status IN ARRAY ARRAY[
    'report_private_details', 'claims', 'notifications', 'matches', 'flags', 'audit_log', 'rate_limits'
  ] LOOP
    v_blocked := false;
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', v_status) INTO v_cnt;
      IF v_cnt = 0 THEN
        v_blocked := true;
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'FAIL: anon could read table %', v_status;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: anon cannot read private details, claims, notifications, matches, flags, audit_log, rate_limits';

  -- ============================================================================
  -- CHECK 3: anon cannot see rejected, expired, or >60-day reports (table & view)
  -- ============================================================================
  SELECT pg_catalog.count(*) INTO v_cnt
  FROM public.reports
  WHERE id IN (v_rejected_a, v_expired_a, v_old_a);
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: anon saw % restricted rows in public.reports', v_cnt;
  END IF;

  SELECT pg_catalog.count(*) INTO v_cnt
  FROM public.public_reports_v
  WHERE id IN (v_rejected_a, v_expired_a, v_old_a);
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: anon saw % restricted rows in public.public_reports_v', v_cnt;
  END IF;

  SELECT pg_catalog.count(*) INTO v_cnt
  FROM public.public_reports_v
  WHERE id = v_found_a;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: anon could not see active recent report in public_reports_v';
  END IF;

  SELECT v.handover_method INTO v_handover_method
  FROM public.public_reports_v v
  WHERE v.id = v_found_a;
  IF v_handover_method <> 'direct' THEN
    RAISE EXCEPTION 'FAIL: anon could not read handover_method from public_reports_v';
  END IF;

  v_blocked := false;
  BEGIN
    EXECUTE 'SELECT user_id FROM public.public_reports_v LIMIT 1';
  EXCEPTION WHEN undefined_column THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: anon could read user_id from public_reports_v';
  END IF;

  v_blocked := false;
  BEGIN
    EXECUTE 'SELECT user_id FROM public.reports LIMIT 1';
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: anon could read user_id from public.reports';
  END IF;
  RAISE NOTICE 'PASS: anon sees active recent reports + handover_method, cannot read user_id, and never sees rejected, expired, or >60-day reports';

  -- ============================================================================
  -- CHECK 4: anon and authenticated cannot execute consume_rate_limit or write_audit_log
  -- ============================================================================
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.consume_rate_limit('anon_probe', 5, 60);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: anon executed consume_rate_limit';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.write_audit_log(NULL, 'probe', 'test', NULL, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: anon executed write_audit_log';
  END IF;

  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.consume_rate_limit('auth_probe', 5, 60);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated executed consume_rate_limit';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.write_audit_log(v_user_a, 'probe', 'test', NULL, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated executed write_audit_log';
  END IF;
  RAISE NOTICE 'PASS: anon and authenticated cannot execute consume_rate_limit or write_audit_log';

  -- ============================================================================
  -- CHECK 5: User B cannot read/edit User A private details or non-public/own reports
  -- ============================================================================
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);

  SELECT pg_catalog.count(*) INTO v_cnt FROM public.report_private_details WHERE report_id = v_found_a;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: user_b read user_a private details';
  END IF;

  SELECT pg_catalog.count(*) INTO v_cnt FROM public.reports WHERE id = v_rejected_a;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: user_b read user_a rejected report';
  END IF;

  UPDATE public.reports SET title = 'Hacked Title' WHERE id = v_found_a;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: user_b edited user_a report';
  END IF;

  UPDATE public.report_private_details SET handover_note = 'Tampered' WHERE report_id = v_found_a;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: user_b edited user_a private details';
  END IF;
  RAISE NOTICE 'PASS: user_b cannot read or edit user_a reports or private details';

  -- ============================================================================
  -- CHECK 6: Normal user cannot change own role/account_status or update reports.status directly
  -- ============================================================================
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);

  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_user_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a updated own role';
  END IF;

  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET account_status = 'suspended' WHERE id = v_user_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a updated own account_status';
  END IF;

  v_blocked := false;
  BEGIN
    UPDATE public.reports SET status = 'resolved' WHERE id = v_found_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a updated reports.status directly';
  END IF;
  RAISE NOTICE 'PASS: user cannot change own role, account_status, or reports.status directly';

  -- ============================================================================
  -- CHECK 7: Report INSERT WITH CHECK & trigger guards (wrong user_id, bad status, wrong photo prefix)
  -- ============================================================================
  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
    VALUES (v_user_b, 'lost', 'keys', 'Spoofed Owner', 'Trying to insert under another user id.', 'canteen', current_date);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a inserted report with user_b user_id';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date, status)
    VALUES (v_user_a, 'lost', 'keys', 'Bad Status', 'Trying to insert report directly as resolved.', 'canteen', current_date, 'resolved');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a inserted report with status != active';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date, public_photo_path)
    VALUES (v_user_a, 'lost', 'keys', 'Wrong Path', 'Trying to reference another user photo path.', 'canteen', current_date, v_user_b::text || '/r1/x.jpg');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: user_a inserted report with user_b photo path';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date, handover_method)
    VALUES (v_user_a, 'lost', 'keys', 'Lost With Handover', 'Lost report must not accept a handover method.', 'canteen', current_date, 'direct');
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: lost report with handover_method was not rejected';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
    VALUES (v_user_a, 'found', 'keys', 'Found No Handover', 'Found report without a handover method must fail.', 'canteen', current_date);
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: found report without handover_method was not rejected';
  END IF;
  RAISE NOTICE 'PASS: invalid user_id, status != active, foreign photo path, and invalid handover_method inserts blocked';

  -- ============================================================================
  -- CHECK 8: Hourly DB insert throttle blocks 11th report insert in 1 hour (fresh user)
  -- ============================================================================
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_throttle_user, 'role', 'authenticated')::text, true);

  FOR v_i IN 1..10 LOOP
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
    VALUES (v_throttle_user, 'lost', 'keys', 'Throttle Item ' || v_i, 'Testing hourly report insert cap number ' || v_i, 'canteen', current_date);
  END LOOP;

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
    VALUES (v_throttle_user, 'lost', 'keys', 'Throttle Item 11', 'This 11th insert within one hour must fail.', 'canteen', current_date);
  EXCEPTION WHEN raise_exception THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: 11th report insert in 1 hour was not blocked';
  END IF;
  RAISE NOTICE 'PASS: 11th report insert in 1 hour blocked by DB throttle trigger';

  -- ============================================================================
  -- CHECK 9: Claims isolation, finder scoping, acceptance semantics & single-accepted index
  -- ============================================================================
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  INSERT INTO public.claims (report_id, claimant_id, evidence_text)
  VALUES (v_found_a, v_user_b, 'Serial ends with 991ES and has blue sticker on cover.')
  RETURNING id INTO v_claim_b;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  INSERT INTO public.claims (report_id, claimant_id, evidence_text)
  VALUES (v_found_a, v_admin, 'Second claimant test evidence string with details.')
  RETURNING id INTO v_claim_admin;

  -- Claimant B cannot see admin's claim on same report
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  SELECT pg_catalog.count(*) INTO v_cnt FROM public.claims WHERE id = v_claim_admin;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: claimant user_b could read another claimant claim';
  END IF;

  -- User B is not finder of v_found_a, so get_claims_for_owned_report must fail
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.get_claims_for_owned_report(v_found_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: non-owner user_b read claims via get_claims_for_owned_report';
  END IF;

  -- User A (finder) reads claims on own found report and accepts v_claim_b
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  SELECT pg_catalog.count(*) INTO v_cnt FROM public.get_claims_for_owned_report(v_found_a);
  IF v_cnt <> 2 THEN
    RAISE EXCEPTION 'FAIL: finder user_a expected 2 claims on owned report, got %', v_cnt;
  END IF;

  PERFORM * FROM public.review_claim_by_owner(v_claim_b, 'accepted', 'Verified serial.');

  SELECT r.status INTO v_status FROM public.reports r WHERE r.id = v_found_a;
  IF v_status <> 'claim_pending' THEN
    RAISE EXCEPTION 'FAIL: accepting claim must keep report at claim_pending, got %', v_status;
  END IF;

  SELECT c.status INTO v_status FROM public.claims c WHERE c.id = v_claim_admin;
  IF v_status <> 'rejected' THEN
    RAISE EXCEPTION 'FAIL: competing claim was not auto-rejected, got %', v_status;
  END IF;

  -- Verify accepted claimant can read handover note via RPC
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  SELECT h.handover_note INTO v_snap FROM public.get_accepted_claim_handover(v_claim_b) h;
  IF v_snap IS NULL THEN
    RAISE EXCEPTION 'FAIL: accepted claimant did not receive handover_note snapshot';
  END IF;

  -- Verify partial unique index blocks a second accepted claim on the same report
  RESET ROLE;
  v_blocked := false;
  BEGIN
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'on', true);
    UPDATE public.claims SET status = 'accepted' WHERE id = v_claim_admin;
    PERFORM pg_catalog.set_config('app.allow_status_transition', 'off', true);
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: partial unique index uq_claims_one_accepted allowed two accepted claims';
  END IF;
  RAISE NOTICE 'PASS: claim isolation, finder scoping, accept semantics, and single-accepted index verified';

  -- ============================================================================
  -- CHECK 10: Normal user cannot execute admin RPCs
  -- ============================================================================
  SET LOCAL ROLE authenticated;
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);

  v_blocked := false;
  BEGIN
    PERFORM public.admin_moderate_report(v_lost_a, 'rejected', 'probe');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: normal user executed admin_moderate_report';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.admin_set_account_status(v_user_b, 'suspended', 'probe');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: normal user executed admin_set_account_status';
  END IF;
  RAISE NOTICE 'PASS: normal user blocked from admin RPCs';

  -- ============================================================================
  -- CHECK 11: Suspended user cannot insert reports, claims, or flags
  -- ============================================================================
  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  PERFORM public.admin_set_account_status(v_user_b, 'suspended', 'Test suspension');

  -- Create a found report as active admin so suspended user_b has an eligible target for the claim check
  INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date, handover_method)
  VALUES (v_admin, 'found', 'books_notes', 'Found Admin Book', 'Found textbook left near auditorium.', 'auditorium', current_date, 'collection_point')
  RETURNING id INTO v_found_admin;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);

  v_blocked := false;
  BEGIN
    INSERT INTO public.reports (user_id, type, category, title, description, location_code, incident_date)
    VALUES (v_user_b, 'lost', 'keys', 'Suspended Insert', 'Suspended user must not create reports.', 'canteen', current_date);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: suspended user inserted report';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.flags (report_id, reporter_id, reason)
    VALUES (v_lost_a, v_user_b, 'spam');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: suspended user inserted flag';
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.claims (report_id, claimant_id, evidence_text)
    VALUES (v_found_admin, v_user_b, 'Suspended user must not be able to submit claims.');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: suspended user inserted claim';
  END IF;
  RAISE NOTICE 'PASS: suspended user blocked from inserting reports, claims, and flags';

  -- ============================================================================
  -- CHECK 12: handle_new_user OAuth display_name normalization & role safety (0008)
  -- ============================================================================
  RESET ROLE;
  PERFORM pg_catalog.set_config('request.jwt.claims', '', true);

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_oauth_full_name, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'oauth-full@example.invalid', '', pg_catalog.now(),
     '{"provider":"google","providers":["google"]}'::jsonb,
     '{"full_name":"Priya Verma"}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_oauth_short, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'oauth-short@example.invalid', '', pg_catalog.now(),
     '{"provider":"google","providers":["google"]}'::jsonb,
     '{"name":"A"}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_oauth_long, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'oauth-long@example.invalid', '', pg_catalog.now(),
     '{"provider":"google","providers":["google"]}'::jsonb,
     pg_catalog.jsonb_build_object('full_name', pg_catalog.repeat('X', 200)),
     pg_catalog.now(), pg_catalog.now()),
    (v_oauth_spaces, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'oauth-spaces@example.invalid', '', pg_catalog.now(),
     '{"provider":"google","providers":["google"]}'::jsonb,
     '{"display_name":"  Rohan   Kumar   Gupta  "}'::jsonb,
     pg_catalog.now(), pg_catalog.now()),
    (v_oauth_admin_try, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'oauth-admin-try@example.invalid', '', pg_catalog.now(),
     '{"provider":"google","providers":["google"]}'::jsonb,
     '{"full_name":"Sneha Nair","role":"admin","account_status":"suspended"}'::jsonb,
     pg_catalog.now(), pg_catalog.now());

  SELECT p.display_name, p.role, p.account_status INTO v_prof_name, v_prof_role, v_prof_status
  FROM public.profiles p WHERE p.id = v_oauth_full_name;
  IF v_prof_name <> 'Priya Verma' OR v_prof_role <> 'user' OR v_prof_status <> 'active' THEN
    RAISE EXCEPTION 'FAIL: full_name OAuth profile mismatch (%, %, %)', v_prof_name, v_prof_role, v_prof_status;
  END IF;

  SELECT p.display_name INTO v_prof_name FROM public.profiles p WHERE p.id = v_oauth_short;
  IF v_prof_name <> 'Student' THEN
    RAISE EXCEPTION 'FAIL: 1-char OAuth name did not fall back to Student (got %)', v_prof_name;
  END IF;

  SELECT p.display_name INTO v_prof_name FROM public.profiles p WHERE p.id = v_oauth_long;
  IF pg_catalog.char_length(v_prof_name) <> 60 THEN
    RAISE EXCEPTION 'FAIL: 200-char OAuth name was not truncated to 60 chars (got %)', pg_catalog.char_length(v_prof_name);
  END IF;

  SELECT p.display_name INTO v_prof_name FROM public.profiles p WHERE p.id = v_oauth_spaces;
  IF v_prof_name <> 'Rohan Kumar Gupta' THEN
    RAISE EXCEPTION 'FAIL: whitespace OAuth name not normalized cleanly (got %)', v_prof_name;
  END IF;

  SELECT p.display_name, p.role, p.account_status INTO v_prof_name, v_prof_role, v_prof_status
  FROM public.profiles p WHERE p.id = v_oauth_admin_try;
  IF v_prof_name <> 'Sneha Nair' OR v_prof_role <> 'user' OR v_prof_status <> 'active' THEN
    RAISE EXCEPTION 'FAIL: metadata role=admin escalated or status changed (%, %, %)', v_prof_name, v_prof_role, v_prof_status;
  END IF;

  RAISE NOTICE 'PASS: handle_new_user normalizes OAuth names (full_name, 1-char, 200-char, whitespace) and ignores metadata role';

  -- ============================================================================
  -- CHECK 13: browse, homepage, and expiry partial indexes exist (0009)
  -- ============================================================================
  SELECT pg_catalog.count(*) INTO v_cnt
  FROM pg_catalog.pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'reports'
    AND indexname IN (
      'idx_reports_public_type_recent',
      'idx_reports_public_location',
      'idx_reports_public_incident_date',
      'idx_reports_expire_match_status_created'
    );

  IF v_cnt <> 4 THEN
    RAISE EXCEPTION 'FAIL: expected 4 browse/expiry partial indexes on public.reports, found %', v_cnt;
  END IF;

  RAISE NOTICE 'PASS: browse, recent-listings, and expiry partial indexes exist on public.reports';
END $$;

ROLLBACK;
