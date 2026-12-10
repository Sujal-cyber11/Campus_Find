-- Purpose: Update public.handle_new_user() to support OAuth metadata (display_name, full_name, name) with normalization while hardcoding role='user' and account_status='active'.
-- Run order: 8 of 8 (run after 0007_handover_method.sql and before supabase/tests/rls_isolation.sql).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_name text;
  v_normalized text;
  v_clean_name text;
BEGIN
  v_raw_name := pg_catalog.coalesce(
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'name'), ''),
    ''
  );

  v_normalized := pg_catalog.btrim(
    pg_catalog.regexp_replace(v_raw_name, '[[:space:]]+', ' ', 'g')
  );
  v_clean_name := pg_catalog.btrim(pg_catalog.left(v_normalized, 60));

  IF pg_catalog.char_length(v_clean_name) < 2 THEN
    v_clean_name := 'Student';
  END IF;

  INSERT INTO public.profiles (id, display_name, role, account_status)
  VALUES (NEW.id, v_clean_name, 'user', 'active')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
