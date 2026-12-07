-- Workdo PostgreSQL Schema Migration 0005
-- Storage Buckets, Storage RLS Policies, and Realtime Publication

-- Create buckets idempotently
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('booking-photos', 'booking-photos', false, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('worker-documents', 'worker-documents', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- Avatars bucket policies (users manage own folder `<uid>/...`, authenticated can view)
CREATE POLICY avatars_public_read ON storage.objects
  FOR SELECT USING (bucket_id = 'avatars');

CREATE POLICY avatars_user_upload ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY avatars_user_update ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY avatars_user_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Booking photos bucket policies (private; uploader, matched/assigned participants, and admin)
CREATE POLICY booking_photos_upload ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'booking-photos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY booking_photos_read ON storage.objects
  FOR SELECT USING (
    bucket_id = 'booking-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE (b.customer_id = auth.uid() OR b.worker_id = auth.uid())
          AND b.customer_id::text = (storage.foldername(name))[1]
      )
      OR EXISTS (
        SELECT 1 FROM public.service_requests sr
        WHERE sr.status IN ('open', 'quoted')
          AND (sr.preferred_worker_id = auth.uid() OR auth.uid() = ANY(sr.matched_worker_ids))
          AND sr.customer_id::text = (storage.foldername(name))[1]
      )
    )
  );

-- Worker documents bucket policies (STRICTLY private: only uploading worker & verified admins)
CREATE POLICY worker_documents_upload ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'worker-documents'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY worker_documents_read_own_or_admin ON storage.objects
  FOR SELECT USING (
    bucket_id = 'worker-documents'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- Enable Supabase Realtime on live operational tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.booking_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.worker_quotes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.service_requests;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

