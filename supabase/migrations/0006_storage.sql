-- Purpose: Storage buckets (public and private) with size/MIME limits and storage.objects RLS policies.
-- Run order: 6 of 6 (run after 0005_rls.sql).

-- 1. Create or update buckets (private bucket is never public; 5 MB cap; JPEG/PNG/WebP only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'report-photos-public',
    'report-photos-public',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'report-photos-private',
    'report-photos-private',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Public bucket policies (report-photos-public)
DROP POLICY IF EXISTS storage_public_photos_select ON storage.objects;
CREATE POLICY storage_public_photos_select ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'report-photos-public');

DROP POLICY IF EXISTS storage_public_photos_insert ON storage.objects;
CREATE POLICY storage_public_photos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'report-photos-public'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  );

DROP POLICY IF EXISTS storage_public_photos_delete ON storage.objects;
CREATE POLICY storage_public_photos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'report-photos-public'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 3. Private bucket policies (report-photos-private: id_card & wallet_cards; owner + admin only, never anon)
DROP POLICY IF EXISTS storage_private_photos_select ON storage.objects;
CREATE POLICY storage_private_photos_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'report-photos-private'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS storage_private_photos_insert ON storage.objects;
CREATE POLICY storage_private_photos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'report-photos-private'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  );

DROP POLICY IF EXISTS storage_private_photos_delete ON storage.objects;
CREATE POLICY storage_private_photos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'report-photos-private'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );
