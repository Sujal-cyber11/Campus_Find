-- Purpose: Core database schema for CampusFind (tables, constraints, indexes, generated search_vec, updated_at & auth signup triggers).
-- Run order: 1 of 6 (run before 0002_functions_core.sql .. 0006_storage.sql).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. profiles (mirrors auth.users; role promoted manually via Supabase SQL only)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 60),
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);

-- 2. reports (publicly queryable listing metadata; sensitive details stay in report_private_details)
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('lost', 'found')),
  category text NOT NULL CHECK (
    category IN (
      'id_card',
      'wallet_cards',
      'electronics',
      'keys',
      'books_notes',
      'accessories',
      'clothing',
      'other'
    )
  ),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 100),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 1000),
  location_code text NOT NULL CHECK (
    location_code IN (
      'main_gate',
      'block_1_admin',
      'block_2_cse',
      'block_3_ece',
      'block_4_it',
      'block_5_mech',
      'central_library',
      'canteen',
      'auditorium',
      'computer_labs',
      'parking_area',
      'sports_ground',
      'other'
    )
  ),
  location_detail text CHECK (location_detail IS NULL OR char_length(btrim(location_detail)) <= 120),
  incident_date date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (
    status IN ('pending', 'active', 'matched', 'claim_pending', 'resolved', 'expired', 'rejected')
  ),
  public_photo_path text CHECK (public_photo_path IS NULL OR char_length(public_photo_path) <= 300),
  has_private_photo boolean NOT NULL DEFAULT false,
  search_vec tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_reports_other_location_detail CHECK (
    location_code <> 'other' OR (location_detail IS NOT NULL AND char_length(btrim(location_detail)) > 0)
  ),
  CONSTRAINT chk_reports_sensitive_no_public_photo CHECK (
    category NOT IN ('id_card', 'wallet_cards') OR public_photo_path IS NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_reports_search_gin ON public.reports USING GIN (search_vec);
CREATE INDEX IF NOT EXISTS idx_reports_browse ON public.reports (status, type, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_user ON public.reports (user_id);

-- 3. report_private_details (private photo path, distinguishing notes, handover instructions)
CREATE TABLE IF NOT EXISTS public.report_private_details (
  report_id uuid PRIMARY KEY REFERENCES public.reports(id) ON DELETE CASCADE,
  private_photo_path text CHECK (private_photo_path IS NULL OR char_length(private_photo_path) <= 300),
  private_notes text CHECK (private_notes IS NULL OR char_length(private_notes) <= 1000),
  handover_note text CHECK (handover_note IS NULL OR char_length(handover_note) <= 500),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

-- 4. claims (ownership claims against found reports; handover_note_snapshot populated only on accept)
CREATE TABLE IF NOT EXISTS public.claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  claimant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  evidence_text text NOT NULL CHECK (char_length(btrim(evidence_text)) BETWEEN 15 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  handover_note_snapshot text CHECK (handover_note_snapshot IS NULL OR char_length(handover_note_snapshot) <= 500),
  reviewer_note text CHECK (reviewer_note IS NULL OR char_length(reviewer_note) <= 300),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  reviewed_at timestamptz,
  CONSTRAINT uq_claims_report_claimant UNIQUE (report_id, claimant_id)
);

CREATE INDEX IF NOT EXISTS idx_claims_report ON public.claims (report_id, status);
CREATE INDEX IF NOT EXISTS idx_claims_claimant ON public.claims (claimant_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_one_accepted ON public.claims (report_id) WHERE status = 'accepted';

-- 5. matches (deduplicated lost-to-found suggestions)
CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  found_report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  confidence text NOT NULL CHECK (confidence IN ('high', 'possible', 'low')),
  signal_breakdown jsonb NOT NULL,
  used_gemini boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_matches_pair UNIQUE (lost_report_id, found_report_id),
  CONSTRAINT chk_matches_distinct_reports CHECK (lost_report_id <> found_report_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_lost ON public.matches (lost_report_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_matches_found ON public.matches (found_report_id, score DESC);

-- 6. notifications (in-app alerts; inserted server-side only)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (
    kind IN ('match_found', 'claim_received', 'claim_accepted', 'claim_rejected', 'report_moderated')
  ),
  title text NOT NULL CHECK (char_length(title) <= 120),
  body text NOT NULL CHECK (char_length(body) <= 300),
  link_path text CHECK (link_path IS NULL OR char_length(link_path) <= 200),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications (user_id, is_read, created_at DESC);

-- 7. flags (community moderation flags on reports)
CREATE TABLE IF NOT EXISTS public.flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('spam', 'inappropriate', 'personal_info', 'fake', 'other')),
  details text CHECK (details IS NULL OR char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_flags_report_reporter UNIQUE (report_id, reporter_id)
);

CREATE INDEX IF NOT EXISTS idx_flags_status ON public.flags (status, created_at DESC);

-- 8. rate_limits (atomic Postgres-backed counters; accessed only via consume_rate_limit)
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL CHECK (count >= 0),
  window_start timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON public.rate_limits (window_start);

-- 9. audit_log (immutable security & moderation log; inserts via write_audit_log only)
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(action) <= 80),
  target_type text NOT NULL CHECK (char_length(target_type) <= 40),
  target_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_log (created_at DESC);

-- Trigger helper: keep reports.updated_at current on updates
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_set_updated_at ON public.reports;
CREATE TRIGGER trg_reports_set_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Auth hook: create a default non-admin profile when a user signs up in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_name text;
  v_clean_name text;
BEGIN
  v_raw_name := pg_catalog.btrim(coalesce(NEW.raw_user_meta_data ->> 'display_name', ''));
  IF pg_catalog.char_length(v_raw_name) < 2 THEN
    v_clean_name := 'Student';
  ELSE
    v_clean_name := pg_catalog.left(v_raw_name, 60);
  END IF;

  INSERT INTO public.profiles (id, display_name, role, account_status)
  VALUES (NEW.id, v_clean_name, 'user', 'active')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();
