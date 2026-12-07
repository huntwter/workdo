-- Workdo PostgreSQL Schema Migration 0008
-- Red Team Security Hardening & Concurrency / Privacy Patches

-- ============================================================================
-- 1. PREVENT DOUBLE CAPTURED PAYMENT TRANSACTIONS AT DATABASE LEVEL
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_tx_one_captured_per_booking
  ON public.payment_transactions(booking_id)
  WHERE status = 'captured';

-- ============================================================================
-- 2. FIX USER_PROFILES PII EMAIL LEAK & ROLE MODE TAMPERING
-- ============================================================================
DROP POLICY IF EXISTS user_profiles_select_authenticated ON public.user_profiles;

CREATE POLICY user_profiles_select_scoped ON public.user_profiles
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE (b.customer_id = auth.uid() AND b.worker_id = user_profiles.user_id)
         OR (b.worker_id = auth.uid() AND b.customer_id = user_profiles.user_id)
    )
  );

CREATE OR REPLACE FUNCTION public.guard_user_profile_role_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trusted boolean;
BEGIN
  v_trusted := current_setting('workdo.trusted_rpc', true) = 'on'
    OR current_setting('role', true) = 'service_role'
    OR public.is_admin();

  IF NOT v_trusted AND NEW.active_role_mode IS DISTINCT FROM OLD.active_role_mode THEN
    IF NEW.active_role_mode NOT IN ('customer', 'worker') THEN
      RAISE EXCEPTION 'Invalid role mode';
    END IF;
    IF NEW.active_role_mode = 'worker' AND NOT public.has_role(auth.uid(), 'worker') THEN
      RAISE EXCEPTION 'User does not hold worker role';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_profile_role_mode ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_role_mode
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_role_mode();

-- Safe public review fetcher exposing ONLY reviewer display name & avatar (never email)
CREATE OR REPLACE FUNCTION public.get_worker_public_reviews(p_worker_id uuid)
RETURNS TABLE (
  id uuid,
  booking_id uuid,
  worker_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  customer_name text,
  customer_avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.booking_id,
    r.worker_id,
    r.rating,
    r.comment,
    r.created_at,
    COALESCE(NULLIF(trim(up.full_name), ''), 'Verified Customer') AS customer_name,
    up.avatar_url AS customer_avatar_url
  FROM public.reviews r
  LEFT JOIN public.user_profiles up ON up.user_id = r.customer_id
  WHERE r.worker_id = p_worker_id
    AND auth.uid() IS NOT NULL
  ORDER BY r.created_at DESC
  LIMIT 30;
$$;

-- ============================================================================
-- 3. ISOLATE CUSTOMER COMPLETION OTP SECRET FROM WORKERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.booking_customer_secrets (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  completion_otp_plain text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.booking_customer_secrets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_customer_secrets_select ON public.booking_customer_secrets;
CREATE POLICY booking_customer_secrets_select ON public.booking_customer_secrets
  FOR SELECT USING (customer_id = auth.uid() OR public.is_admin());

-- Wipe any legacy plaintext OTP values from worker-readable tables
DO $$
BEGIN
  PERFORM set_config('workdo.trusted_rpc', 'on', true);
  INSERT INTO public.booking_customer_secrets (booking_id, customer_id, completion_otp_plain)
  SELECT booking_id, customer_id, completion_otp_plain
  FROM public.booking_private_details
  WHERE completion_otp_plain IS NOT NULL
  ON CONFLICT (booking_id) DO NOTHING;

  UPDATE public.booking_private_details SET completion_otp_plain = NULL WHERE completion_otp_plain IS NOT NULL;
  UPDATE public.bookings SET completion_otp_last4 = NULL WHERE completion_otp_last4 IS NOT NULL;
END $$;

CREATE OR REPLACE FUNCTION public._create_booking_from_acceptance(
  p_req public.service_requests,
  p_worker_id uuid,
  p_quote public.worker_quotes,
  p_actor_id uuid,
  p_actor_role public.user_role
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_priv public.service_request_private_addresses%ROWTYPE;
  v_cust public.users%ROWTYPE;
  v_labour bigint;
  v_visit bigint;
  v_materials bigint;
  v_add bigint;
  v_subtotal bigint;
  v_fin RECORD;
  v_otp text;
  v_otp_hash text;
  v_booking_num text;
  v_phone_masked text;
BEGIN
  PERFORM set_config('workdo.trusted_rpc', 'on', true);

  IF p_quote.id IS NOT NULL THEN
    v_labour := p_quote.labour_paise;
    v_visit := p_quote.visit_fee_paise;
    v_materials := p_quote.materials_paise;
    v_add := p_quote.additional_paise;
    v_subtotal := p_quote.total_paise;
  ELSE
    v_labour := COALESCE(p_req.quoted_fixed_paise, 0);
    v_visit := 0;
    v_materials := 0;
    v_add := 0;
    v_subtotal := v_labour;
  END IF;

  SELECT * INTO v_fin FROM public.compute_booking_financials(v_subtotal, p_req.category_id);

  v_otp := lpad((floor(random() * 9000) + 1000)::text, 4, '0');
  v_otp_hash := encode(digest(v_otp, 'sha256'), 'hex');
  v_booking_num := 'WD-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.bookings (
    booking_number, request_id, active_quote_id, customer_id, worker_id,
    category_id, worker_service_id, status, payment_status, pricing_type,
    public_area_label, city, pin_code, scheduled_date, scheduled_slot,
    labour_paise, visit_fee_paise, materials_paise, additional_paise,
    subtotal_paise, commission_rate_bps, commission_paise, payment_fee_paise,
    tax_paise, total_paise, worker_net_paise, completion_otp_hash, completion_otp_last4
  ) VALUES (
    v_booking_num, p_req.id, p_quote.id, p_req.customer_id, p_worker_id,
    p_req.category_id, p_req.worker_service_id, 'CONFIRMED', 'unpaid', p_req.pricing_type,
    p_req.public_area_label, p_req.city, p_req.pin_code,
    COALESCE(p_quote.proposed_date, p_req.preferred_date),
    COALESCE(p_quote.proposed_slot, p_req.preferred_slot),
    v_labour, v_visit, v_materials, v_add,
    v_subtotal, v_fin.commission_rate_bps, v_fin.commission_paise, v_fin.payment_fee_paise,
    v_fin.tax_paise, v_fin.total_paise, v_fin.worker_net_paise, v_otp_hash, NULL
  ) RETURNING * INTO v_booking;

  SELECT * INTO v_priv FROM public.service_request_private_addresses WHERE request_id = p_req.id;
  SELECT * INTO v_cust FROM public.users WHERE id = p_req.customer_id;

  v_phone_masked := CASE
    WHEN v_cust.phone IS NOT NULL THEN left(v_cust.phone, 6) || 'XXXX' || right(v_cust.phone, 2)
    ELSE NULL
  END;

  INSERT INTO public.booking_private_details (
    booking_id, customer_id, worker_id, full_address_json, customer_phone_masked, completion_otp_plain
  ) VALUES (
    v_booking.id, p_req.customer_id, p_worker_id,
    COALESCE(v_priv.full_address_json, '{}'::jsonb), v_phone_masked, NULL
  );

  INSERT INTO public.booking_customer_secrets (
    booking_id, customer_id, completion_otp_plain
  ) VALUES (
    v_booking.id, p_req.customer_id, v_otp
  );

  INSERT INTO public.booking_events (booking_id, previous_status, new_status, actor_id, actor_role, note)
  VALUES (v_booking.id, 'REQUESTED', 'CONFIRMED', p_actor_id, p_actor_role, 'Booking confirmed');

  INSERT INTO public.booking_messages (booking_id, sender_id, message_type, body)
  VALUES (v_booking.id, p_actor_id, 'system', 'Booking ' || v_booking_num || ' is confirmed. You can coordinate details here.');

  RETURN v_booking;
END;
$$;

-- ============================================================================
-- 4. HARDEN BOOKING-PHOTOS STORAGE OBJECT POLICY (OBJECT-EXACT SCOPING)
-- ============================================================================
DROP POLICY IF EXISTS booking_photos_read ON storage.objects;

CREATE POLICY booking_photos_read ON storage.objects
  FOR SELECT USING (
    bucket_id = 'booking-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.bookings b
        JOIN public.service_requests sr ON sr.id = b.request_id
        WHERE (b.customer_id = auth.uid() OR b.worker_id = auth.uid())
          AND name = ANY(sr.photo_urls)
      )
      OR EXISTS (
        SELECT 1
        FROM public.service_requests sr
        WHERE sr.status IN ('open', 'quoted')
          AND (sr.preferred_worker_id = auth.uid() OR auth.uid() = ANY(sr.matched_worker_ids))
          AND NOT (auth.uid() = ANY(sr.rejected_worker_ids))
          AND name = ANY(sr.photo_urls)
      )
    )
  );

-- ============================================================================
-- 5. HARDEN CREATE_SERVICE_REQUEST, ACCEPT, QUOTE, REJECT AUTHORIZATION
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_service_request(
  p_idempotency_key text,
  p_category_id uuid,
  p_worker_service_id uuid,
  p_preferred_worker_id uuid,
  p_address_id uuid,
  p_address_snapshot jsonb,
  p_problem_description text,
  p_photo_urls text[],
  p_preferred_date date,
  p_preferred_slot text
)
RETURNS public.service_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.service_requests%ROWTYPE;
  v_addr public.customer_addresses%ROWTYPE;
  v_ws public.worker_services%ROWTYPE;
  v_cat public.service_categories%ROWTYPE;
  v_public_label text;
  v_city text;
  v_state text;
  v_pin text;
  v_lat double precision;
  v_lng double precision;
  v_full_json jsonb;
  v_pricing_type public.pricing_type;
  v_fixed_paise bigint := NULL;
  v_matched uuid[];
  v_req public.service_requests%ROWTYPE;
  v_w uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Scoped idempotency guard: prevent cross-user IDOR on idempotency key collision
  SELECT * INTO v_existing
  FROM public.service_requests
  WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.customer_id <> v_uid THEN
      RAISE EXCEPTION 'Idempotency key conflict';
    END IF;
    RETURN v_existing;
  END IF;

  SELECT * INTO v_cat FROM public.service_categories WHERE id = p_category_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive service category';
  END IF;

  IF p_address_id IS NOT NULL THEN
    SELECT * INTO v_addr
    FROM public.customer_addresses
    WHERE id = p_address_id AND customer_id = v_uid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Address not found for customer';
    END IF;
    v_city := v_addr.city;
    v_state := v_addr.state;
    v_pin := v_addr.pin_code;
    v_public_label := v_addr.locality || ', ' || v_addr.city || ' ' || v_addr.pin_code;
    v_lat := CASE WHEN v_addr.latitude IS NOT NULL THEN round(v_addr.latitude::numeric, 2)::double precision ELSE NULL END;
    v_lng := CASE WHEN v_addr.longitude IS NOT NULL THEN round(v_addr.longitude::numeric, 2)::double precision ELSE NULL END;
    v_full_json := jsonb_build_object(
      'label', v_addr.label,
      'address_line1', v_addr.address_line1,
      'address_line2', v_addr.address_line2,
      'landmark', v_addr.landmark,
      'locality', v_addr.locality,
      'city', v_addr.city,
      'state', v_addr.state,
      'pin_code', v_addr.pin_code,
      'latitude', v_addr.latitude,
      'longitude', v_addr.longitude
    );
  ELSE
    v_city := trim(COALESCE(p_address_snapshot->>'city', ''));
    v_state := trim(COALESCE(p_address_snapshot->>'state', ''));
    v_pin := trim(COALESCE(p_address_snapshot->>'pin_code', ''));
    IF v_city = '' OR v_state = '' OR v_pin !~ '^[1-9][0-9]{5}$' THEN
      RAISE EXCEPTION 'Valid city, state, and 6-digit PIN code are required';
    END IF;
    v_public_label := COALESCE(NULLIF(trim(p_address_snapshot->>'locality'), ''), v_city) || ', ' || v_city || ' ' || v_pin;
    v_lat := CASE WHEN p_address_snapshot ? 'latitude' AND p_address_snapshot->>'latitude' IS NOT NULL
      THEN round((p_address_snapshot->>'latitude')::numeric, 2)::double precision ELSE NULL END;
    v_lng := CASE WHEN p_address_snapshot ? 'longitude' AND p_address_snapshot->>'longitude' IS NOT NULL
      THEN round((p_address_snapshot->>'longitude')::numeric, 2)::double precision ELSE NULL END;
    v_full_json := p_address_snapshot;
  END IF;

  v_pricing_type := v_cat.default_pricing_type;
  IF p_worker_service_id IS NOT NULL THEN
    SELECT * INTO v_ws
    FROM public.worker_services
    WHERE id = p_worker_service_id
      AND is_active = true
      AND category_id = p_category_id
      AND (p_preferred_worker_id IS NULL OR worker_id = p_preferred_worker_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected service does not match category or professional';
    END IF;
    v_pricing_type := v_ws.pricing_type;
    v_fixed_paise := v_ws.fixed_price_paise;
  END IF;

  IF p_preferred_worker_id IS NOT NULL THEN
    SELECT ARRAY[wp.user_id] INTO v_matched
    FROM public.worker_profiles wp
    WHERE wp.user_id = p_preferred_worker_id AND wp.verification_status = 'approved';
    IF v_matched IS NULL OR array_length(v_matched, 1) IS NULL THEN
      RAISE EXCEPTION 'Selected worker is not approved for bookings';
    END IF;
  ELSE
    SELECT COALESCE(ARRAY_AGG(m.worker_id), '{}') INTO v_matched
    FROM public.match_nearby_workers(p_category_id, v_city, v_lat, v_lng, 0, 0, false, 15) m;
  END IF;

  INSERT INTO public.service_requests (
    idempotency_key, customer_id, category_id, worker_service_id,
    preferred_worker_id, address_id, public_area_label, city, state, pin_code,
    approx_lat, approx_lng, problem_description, photo_urls, preferred_date,
    preferred_slot, pricing_type, quoted_fixed_paise, status, matched_worker_ids
  ) VALUES (
    p_idempotency_key, v_uid, p_category_id, p_worker_service_id,
    p_preferred_worker_id, p_address_id, v_public_label, v_city, v_state, v_pin,
    v_lat, v_lng, trim(p_problem_description), COALESCE(p_photo_urls, '{}'),
    p_preferred_date, p_preferred_slot, v_pricing_type, v_fixed_paise, 'open',
    COALESCE(v_matched, '{}')
  ) RETURNING * INTO v_req;

  INSERT INTO public.service_request_private_addresses (request_id, customer_id, full_address_json)
  VALUES (v_req.id, v_uid, v_full_json);

  IF v_req.matched_worker_ids IS NOT NULL THEN
    FOREACH v_w IN ARRAY v_req.matched_worker_ids LOOP
      INSERT INTO public.notifications (user_id, type, title, body, data_json)
      VALUES (
        v_w,
        'new_request',
        'New ' || v_cat.name || ' request',
        'Job near ' || v_public_label || ' on ' || to_char(p_preferred_date, 'DD Mon'),
        jsonb_build_object('request_id', v_req.id, 'category_id', p_category_id)
      );
    END LOOP;
  END IF;

  RETURN v_req;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_service_request(p_request_id uuid)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.service_requests%ROWTYPE;
  v_wp public.worker_profiles%ROWTYPE;
  v_empty_quote public.worker_quotes%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_offers_cat boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_wp FROM public.worker_profiles WHERE user_id = v_uid;
  IF NOT FOUND OR v_wp.verification_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved workers can accept service requests';
  END IF;

  SELECT * INTO v_req
  FROM public.service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service request not found';
  END IF;

  IF v_req.customer_id = v_uid THEN
    RAISE EXCEPTION 'Customer cannot accept their own service request';
  END IF;

  IF v_req.expires_at < now() THEN
    UPDATE public.service_requests SET status = 'expired' WHERE id = v_req.id;
    RAISE EXCEPTION 'This service request has expired';
  END IF;

  IF v_req.status NOT IN ('open', 'quoted') THEN
    RAISE EXCEPTION 'Service request is no longer open (current status: %)', v_req.status;
  END IF;

  IF v_req.pricing_type <> 'fixed' OR v_req.quoted_fixed_paise IS NULL OR v_req.quoted_fixed_paise <= 0 THEN
    RAISE EXCEPTION 'Quotation-based requests require submitting a quote rather than direct acceptance';
  END IF;

  IF v_req.preferred_worker_id IS NOT NULL AND v_req.preferred_worker_id <> v_uid THEN
    RAISE EXCEPTION 'This request was directed to another professional';
  END IF;

  IF v_uid = ANY(v_req.rejected_worker_ids) THEN
    RAISE EXCEPTION 'You have already rejected this service request';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.worker_services ws
    WHERE ws.worker_id = v_uid AND ws.category_id = v_req.category_id AND ws.is_active = true
  ) INTO v_offers_cat;

  IF v_req.preferred_worker_id IS NULL
     AND NOT (v_uid = ANY(v_req.matched_worker_ids))
     AND NOT v_offers_cat THEN
    RAISE EXCEPTION 'Worker is not eligible or matched for this service category';
  END IF;

  UPDATE public.service_requests
  SET status = 'accepted'
  WHERE id = v_req.id;

  v_booking := public._create_booking_from_acceptance(v_req, v_uid, v_empty_quote, v_uid, 'worker');

  INSERT INTO public.notifications (user_id, type, title, body, data_json)
  VALUES (
    v_req.customer_id,
    'worker_accepted',
    'Worker confirmed your booking',
    v_wp.display_name || ' accepted booking ' || v_booking.booking_number,
    jsonb_build_object('booking_id', v_booking.id, 'request_id', v_req.id)
  );

  RETURN v_booking;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_service_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.service_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_req FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  IF v_req.preferred_worker_id IS DISTINCT FROM v_uid AND NOT (v_uid = ANY(v_req.matched_worker_ids)) THEN
    RAISE EXCEPTION 'Not matched to this service request';
  END IF;

  UPDATE public.service_requests
  SET
    rejected_worker_ids = array_append(
      array_remove(rejected_worker_ids, v_uid),
      v_uid
    ),
    status = CASE
      WHEN preferred_worker_id = v_uid THEN 'declined'::public.service_request_status
      ELSE status
    END
  WHERE id = p_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_worker_quote(
  p_request_id uuid,
  p_booking_id uuid,
  p_is_additional_work boolean,
  p_labour_paise bigint,
  p_visit_fee_paise bigint,
  p_materials_paise bigint,
  p_additional_paise bigint,
  p_notes text,
  p_proposed_date date DEFAULT NULL,
  p_proposed_slot text DEFAULT NULL
)
RETURNS public.worker_quotes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_wp public.worker_profiles%ROWTYPE;
  v_req public.service_requests%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_quote public.worker_quotes%ROWTYPE;
  v_total bigint;
  v_offers_cat boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_wp FROM public.worker_profiles WHERE user_id = v_uid;
  IF NOT FOUND OR v_wp.verification_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved workers can submit quotations';
  END IF;

  IF COALESCE(p_labour_paise, 0) < 0
     OR COALESCE(p_visit_fee_paise, 0) < 0
     OR COALESCE(p_materials_paise, 0) < 0
     OR COALESCE(p_additional_paise, 0) < 0 THEN
    RAISE EXCEPTION 'Line items cannot be negative';
  END IF;

  v_total := COALESCE(p_labour_paise, 0) + COALESCE(p_visit_fee_paise, 0) + COALESCE(p_materials_paise, 0) + COALESCE(p_additional_paise, 0);
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Quotation total must be greater than zero';
  END IF;

  IF p_is_additional_work THEN
    SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
    IF NOT FOUND OR v_booking.worker_id <> v_uid THEN
      RAISE EXCEPTION 'Booking not found for this worker';
    END IF;
    IF v_booking.status NOT IN ('ARRIVED', 'IN_PROGRESS') THEN
      RAISE EXCEPTION 'Additional work quotes can only be raised during active job execution';
    END IF;
    IF v_booking.payment_status IN ('paid', 'partially_refunded', 'refunded') THEN
      RAISE EXCEPTION 'Cannot add additional work charges after payment settlement';
    END IF;

    INSERT INTO public.worker_quotes (
      request_id, booking_id, worker_id, is_additional_work,
      labour_paise, visit_fee_paise, materials_paise, additional_paise,
      notes, status, expires_at
    ) VALUES (
      v_booking.request_id, v_booking.id, v_uid, true,
      COALESCE(p_labour_paise, 0), COALESCE(p_visit_fee_paise, 0),
      COALESCE(p_materials_paise, 0), COALESCE(p_additional_paise, 0),
      COALESCE(p_notes, ''), 'additional_pending', now() + interval '6 hours'
    ) RETURNING * INTO v_quote;

    INSERT INTO public.booking_messages (booking_id, sender_id, message_type, body)
    VALUES (v_booking.id, v_uid, 'system', 'Additional work quote submitted for customer approval.');

    INSERT INTO public.notifications (user_id, type, title, body, data_json)
    VALUES (
      v_booking.customer_id,
      'quote_received',
      'Additional work quote received',
      v_wp.display_name || ' sent an additional work estimate for approval.',
      jsonb_build_object('booking_id', v_booking.id, 'quote_id', v_quote.id)
    );
  ELSE
    SELECT * INTO v_req FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Service request not found';
    END IF;
    IF v_req.customer_id = v_uid THEN
      RAISE EXCEPTION 'Customer cannot quote their own request';
    END IF;
    IF v_req.status NOT IN ('open', 'quoted') OR v_req.expires_at < now() THEN
      RAISE EXCEPTION 'Service request is closed or expired';
    END IF;
    IF v_req.preferred_worker_id IS NOT NULL AND v_req.preferred_worker_id <> v_uid THEN
      RAISE EXCEPTION 'This request was directed to another professional';
    END IF;
    IF v_uid = ANY(v_req.rejected_worker_ids) THEN
      RAISE EXCEPTION 'Cannot quote a request you previously rejected';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.worker_services ws
      WHERE ws.worker_id = v_uid AND ws.category_id = v_req.category_id AND ws.is_active = true
    ) INTO v_offers_cat;

    IF v_req.preferred_worker_id IS NULL
       AND NOT (v_uid = ANY(v_req.matched_worker_ids))
       AND NOT v_offers_cat THEN
      RAISE EXCEPTION 'Worker is not matched or active for this category';
    END IF;

    INSERT INTO public.worker_quotes (
      request_id, worker_id, is_additional_work,
      labour_paise, visit_fee_paise, materials_paise, additional_paise,
      notes, proposed_date, proposed_slot, status, expires_at
    ) VALUES (
      v_req.id, v_uid, false,
      COALESCE(p_labour_paise, 0), COALESCE(p_visit_fee_paise, 0),
      COALESCE(p_materials_paise, 0), COALESCE(p_additional_paise, 0),
      COALESCE(p_notes, ''), p_proposed_date, p_proposed_slot,
      'pending', LEAST(v_req.expires_at, now() + interval '12 hours')
    ) RETURNING * INTO v_quote;

    UPDATE public.service_requests SET status = 'quoted' WHERE id = v_req.id AND status = 'open';

    INSERT INTO public.notifications (user_id, type, title, body, data_json)
    VALUES (
      v_req.customer_id,
      'quote_received',
      'New quotation received',
      v_wp.display_name || ' sent a quotation for your request.',
      jsonb_build_object('request_id', v_req.id, 'quote_id', v_quote.id)
    );
  END IF;

  RETURN v_quote;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_quote(p_quote_id uuid, p_accept boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_quote public.worker_quotes%ROWTYPE;
  v_req public.service_requests%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_fin RECORD;
  v_new_subtotal bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_quote FROM public.worker_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  SELECT * INTO v_req FROM public.service_requests WHERE id = v_quote.request_id FOR UPDATE;
  IF NOT FOUND OR v_req.customer_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized to respond to this quotation';
  END IF;

  IF v_quote.is_additional_work THEN
    IF v_quote.status <> 'additional_pending' THEN
      RAISE EXCEPTION 'Additional work quote already resolved';
    END IF;
    IF p_accept AND v_quote.expires_at < now() THEN
      UPDATE public.worker_quotes SET status = 'expired', responded_at = now() WHERE id = v_quote.id;
      RAISE EXCEPTION 'Quote has expired';
    END IF;

    IF p_accept THEN
      PERFORM set_config('workdo.trusted_rpc', 'on', true);
      SELECT * INTO v_booking FROM public.bookings WHERE id = v_quote.booking_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking not found for additional work quote';
      END IF;
      IF v_booking.status NOT IN ('ARRIVED', 'IN_PROGRESS', 'AWAITING_CUSTOMER_CONFIRMATION') THEN
        RAISE EXCEPTION 'Additional work quote can only be approved before booking completion';
      END IF;
      IF v_booking.payment_status IN ('paid', 'partially_refunded', 'refunded') THEN
        RAISE EXCEPTION 'Cannot add additional work charges after payment settlement';
      END IF;

      v_new_subtotal := v_booking.subtotal_paise + v_quote.total_paise;
      SELECT * INTO v_fin FROM public.compute_booking_financials(v_new_subtotal, v_booking.category_id);

      UPDATE public.bookings SET
        labour_paise = labour_paise + v_quote.labour_paise,
        materials_paise = materials_paise + v_quote.materials_paise,
        additional_paise = additional_paise + v_quote.additional_paise + v_quote.visit_fee_paise,
        subtotal_paise = v_new_subtotal,
        commission_rate_bps = v_fin.commission_rate_bps,
        commission_paise = v_fin.commission_paise,
        payment_fee_paise = v_fin.payment_fee_paise,
        tax_paise = v_fin.tax_paise,
        total_paise = v_fin.total_paise,
        worker_net_paise = v_fin.worker_net_paise
      WHERE id = v_booking.id
      RETURNING * INTO v_booking;

      UPDATE public.worker_quotes SET status = 'additional_approved', responded_at = now() WHERE id = v_quote.id;
      INSERT INTO public.booking_messages (booking_id, sender_id, message_type, body)
      VALUES (v_booking.id, v_uid, 'system', 'Customer approved additional work estimate.');
      RETURN jsonb_build_object('booking', to_jsonb(v_booking), 'quote_status', 'additional_approved');
    ELSE
      UPDATE public.worker_quotes SET status = 'additional_declined', responded_at = now() WHERE id = v_quote.id;
      RETURN jsonb_build_object('booking_id', v_quote.booking_id, 'quote_status', 'additional_declined');
    END IF;
  END IF;

  IF v_quote.status <> 'pending' THEN
    RAISE EXCEPTION 'Quotation is no longer pending';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.worker_quotes SET status = 'declined', responded_at = now() WHERE id = v_quote.id;
    INSERT INTO public.notifications (user_id, type, title, body, data_json)
    VALUES (
      v_quote.worker_id, 'quote_declined', 'Quotation declined',
      'Customer declined your quotation for ' || v_req.public_area_label,
      jsonb_build_object('request_id', v_req.id, 'quote_id', v_quote.id)
    );
    RETURN jsonb_build_object('quote_status', 'declined');
  END IF;

  IF v_quote.expires_at < now() THEN
    UPDATE public.worker_quotes SET status = 'expired', responded_at = now() WHERE id = v_quote.id;
    RAISE EXCEPTION 'Quotation has expired';
  END IF;

  IF v_req.status NOT IN ('open', 'quoted') THEN
    RAISE EXCEPTION 'Service request has already been booked or closed';
  END IF;

  UPDATE public.worker_quotes SET status = 'accepted', responded_at = now() WHERE id = v_quote.id;
  UPDATE public.worker_quotes
    SET status = 'superseded', responded_at = now()
    WHERE request_id = v_req.id AND id <> v_quote.id AND status = 'pending';

  UPDATE public.service_requests SET status = 'accepted' WHERE id = v_req.id;

  v_booking := public._create_booking_from_acceptance(v_req, v_quote.worker_id, v_quote, v_uid, 'customer');

  INSERT INTO public.notifications (user_id, type, title, body, data_json)
  VALUES (
    v_quote.worker_id, 'booking_confirmed', 'Quotation accepted!',
    'Booking ' || v_booking.booking_number || ' is confirmed.',
    jsonb_build_object('booking_id', v_booking.id, 'request_id', v_req.id)
  );

  RETURN jsonb_build_object('booking', to_jsonb(v_booking), 'quote_status', 'accepted');
END;
$$;

