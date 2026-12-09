-- Purpose: Add reports.handover_method with type-coupled CHECK constraint, update grants, and recreate public_reports_v.
-- Run order: 7 of 7 (run after 0006_storage.sql and before supabase/tests/rls_isolation.sql).

-- 1. Add handover_method column and enforce lost=NULL / found IN ('direct','collection_point')
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS handover_method text;

ALTER TABLE public.reports
  DROP CONSTRAINT IF EXISTS chk_reports_handover_method;

ALTER TABLE public.reports
  ADD CONSTRAINT chk_reports_handover_method CHECK (
    (type = 'lost' AND handover_method IS NULL)
    OR (
      type = 'found'
      AND handover_method IS NOT NULL
      AND handover_method IN ('direct', 'collection_point')
    )
  );

-- 2. Extend anon SELECT and authenticated UPDATE column grants to include handover_method
GRANT SELECT (handover_method) ON public.reports TO anon;
GRANT UPDATE (handover_method) ON public.reports TO authenticated;

-- 3. Recreate public_reports_v preserving column order and appending handover_method last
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
  created_at,
  handover_method
FROM public.reports
WHERE status IN ('active', 'matched', 'claim_pending', 'resolved')
  AND created_at >= pg_catalog.now() - interval '60 days';

REVOKE ALL ON public.public_reports_v FROM PUBLIC;
GRANT SELECT ON public.public_reports_v TO anon, authenticated;
