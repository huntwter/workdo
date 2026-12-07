-- Workdo PostgreSQL Schema Migration 0003
-- Indexes, Auth Bootstrap, Anti-Tampering Guards, State Machine & Transactional RPCs

-- ============================================================================
-- 1. INDEXES & UNIQUENESS CONSTRAINTS
-- ============================================================================

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX idx_user_roles_role ON public.user_roles(role);

CREATE INDEX idx_customer_addresses_customer_id ON public.customer_addresses(customer_id);
CREATE UNIQUE INDEX idx_customer_addresses_one_default
  ON public.customer_addresses(customer_id) WHERE is_default = true;

CREATE INDEX idx_worker_profiles_status_online ON public.worker_profiles(verification_status, is_online);
CREATE INDEX idx_worker_profiles_city ON public.worker_profiles(working_city);
CREATE INDEX idx_worker_profiles_skills ON public.worker_profiles USING GIN(skills);

CREATE INDEX idx_worker_documents_worker_id ON public.worker_documents(worker_id);
CREATE INDEX idx_worker_documents_status ON public.worker_documents(status);

CREATE INDEX idx_worker_services_worker_id ON public.worker_services(worker_id);
CREATE INDEX idx_worker_services_category_active ON public.worker_services(category_id, is_active);

CREATE INDEX idx_service_requests_customer ON public.service_requests(customer_id, created_at DESC);
CREATE INDEX idx_service_requests_status_expires ON public.service_requests(status, expires_at);
CREATE INDEX idx_service_requests_category ON public.service_requests(category_id, city);
CREATE INDEX idx_service_requests_matched_workers ON public.service_requests USING GIN(matched_worker_ids);

-- Prevent multiple workers from creating competing non-cancelled bookings for one request
CREATE UNIQUE INDEX idx_bookings_one_active_per_request
  ON public.bookings(request_id) WHERE status <> 'CANCELLED';

CREATE INDEX idx_bookings_customer_status ON public.bookings(customer_id, status, created_at DESC);
CREATE INDEX idx_bookings_worker_status ON public.bookings(worker_id, status, created_at DESC);
CREATE INDEX idx_bookings_payment_status ON public.bookings(payment_status);

CREATE INDEX idx_worker_quotes_request ON public.worker_quotes(request_id, status);
CREATE INDEX idx_worker_quotes_booking ON public.worker_quotes(booking_id, status);
CREATE INDEX idx_worker_quotes_worker ON public.worker_quotes(worker_id, created_at DESC);

CREATE INDEX idx_booking_events_booking ON public.booking_events(booking_id, created_at ASC);
CREATE INDEX idx_booking_messages_booking ON public.booking_messages(booking_id, created_at ASC);

CREATE UNIQUE INDEX idx_platform_fee_one_active_per_scope
  ON public.platform_fee_configs(COALESCE(category_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE is_active = true;

CREATE INDEX idx_payment_orders_booking ON public.payment_orders(booking_id);
CREATE INDEX idx_payment_transactions_booking ON public.payment_transactions(booking_id);
CREATE INDEX idx_worker_settlements_worker_status ON public.worker_settlements(worker_id, status);
CREATE INDEX idx_reviews_worker ON public.reviews(worker_id, created_at DESC);
CREATE INDEX idx_disputes_status ON public.disputes(status, created_at DESC);
CREATE INDEX idx_notifications_user_created ON public.notifications(user_id, created_at DESC);
CREATE INDEX idx_admin_audit_logs_created ON public.admin_audit_logs(created_at DESC);

-- ============================================================================
-- 2. AUTH & SECURITY HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.has_role(p_user_id uuid, p_role public.user_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_user_id AND role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.has_role(auth.uid(), 'admin'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_booking_participant(p_booking_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = p_booking_id
      AND (b.customer_id = auth.uid() OR b.worker_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_booking_confirmed_for_worker(p_booking_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = p_booking_id
      AND b.worker_id = auth.uid()
      AND b.status IN (
        'CONFIRMED',
        'WORKER_EN_ROUTE',
        'ARRIVED',
        'IN_PROGRESS',
        'AWAITING_CUSTOMER_CONFIRMATION',
        'COMPLETED',
        'DISPUTED'
      )
  );
$$;

-- Bootstrap user rows when a new Supabase auth.users record is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
  v_name text;
BEGIN
  v_phone := NULLIF(trim(COALESCE(NEW.phone, '')), '');
  IF v_phone IS NOT NULL AND v_phone !~ '^\+91[6-9][0-9]{9}$' THEN
    IF v_phone ~ '^[6-9][0-9]{9}$' THEN
      v_phone := '+91' || v_phone;
    ELSIF v_phone ~ '^91[6-9][0-9]{9}$' THEN
      v_phone := '+' || v_phone;
    ELSE
      v_phone := NULL;
    END IF;
  END IF;

  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    'Workdo User'
  );

  INSERT INTO public.users (id, phone)
  VALUES (NEW.id, v_phone)
  ON CONFLICT (id) DO UPDATE SET phone = COALESCE(EXCLUDED.phone, public.users.phone);

  INSERT INTO public.user_profiles (user_id, full_name, email)
  VALUES (NEW.id, v_name, NEW.email)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 3. ANTI-TAMPERING GUARDS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_worker_profile_sensitive_columns()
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

  IF NOT v_trusted THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
      OR NEW.verification_notes IS DISTINCT FROM OLD.verification_notes
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
      OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
      OR NEW.avg_rating IS DISTINCT FROM OLD.avg_rating
      OR NEW.total_reviews IS DISTINCT FROM OLD.total_reviews
      OR NEW.total_completed_jobs IS DISTINCT FROM OLD.total_completed_jobs THEN
      RAISE EXCEPTION 'Unauthorized modification of protected worker verification or rating fields';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_worker_profile_sensitive
  BEFORE UPDATE ON public.worker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_worker_profile_sensitive_columns();

CREATE OR REPLACE FUNCTION public.guard_booking_direct_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trusted boolean;
BEGIN
  v_trusted := current_setting('workdo.trusted_rpc', true) = 'on'
    OR current_setting('role', true) = 'service_role';

  IF NOT v_trusted THEN
    RAISE EXCEPTION 'Bookings must be modified through validated booking engine RPCs or backend functions';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_bookings_mutation
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_booking_direct_mutation();

-- ============================================================================
-- 4. PRICING & COMMISSION HELPERS (INTEGER PAISE)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.compute_booking_financials(
  p_subtotal_paise bigint,
  p_category_id uuid
)
RETURNS TABLE (
  commission_rate_bps integer,
  commission_paise bigint,
  payment_fee_paise bigint,
  tax_paise bigint,
  total_paise bigint,
  worker_net_paise bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.platform_fee_configs%ROWTYPE;
  v_comm_bps integer := 800;
  v_pay_bps integer := 0;
  v_tax_bps integer := 0;
  v_min_comm bigint := 0;
  v_comm bigint;
  v_pay bigint;
  v_tax bigint;
  v_net bigint;
BEGIN
  SELECT * INTO v_cfg
  FROM public.platform_fee_configs
  WHERE is_active = true AND category_id = p_category_id
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_cfg
    FROM public.platform_fee_configs
    WHERE is_active = true AND category_id IS NULL
    LIMIT 1;
  END IF;

  IF FOUND THEN
    v_comm_bps := v_cfg.commission_bps;
    v_pay_bps := v_cfg.payment_fee_bps;
    v_tax_bps := v_cfg.tax_bps;
    v_min_comm := v_cfg.min_commission_paise;
  END IF;

  v_comm := GREATEST(v_min_comm, ((p_subtotal_paise * v_comm_bps) + 5000) / 10000);
  IF v_comm > p_subtotal_paise THEN
    v_comm := p_subtotal_paise;
  END IF;

  v_pay := ((p_subtotal_paise * v_pay_bps) + 5000) / 10000;
  v_tax := ((v_comm * v_tax_bps) + 5000) / 10000;
  v_net := GREATEST(0, p_subtotal_paise - v_comm - v_pay - v_tax);

  RETURN QUERY SELECT v_comm_bps, v_comm, v_pay, v_tax, p_subtotal_paise, v_net;
END;
$$;

-- ============================================================================
-- 5. WORKER ONBOARDING & LOCATION MATCHING
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_for_worker_profile(
  p_display_name text,
  p_bio text,
  p_experience_years integer,
  p_skills text[],
  p_languages text[],
  p_working_locality text,
  p_working_city text,
  p_working_state text,
  p_working_pin_code text,
  p_approx_lat double precision,
  p_approx_lng double precision,
  p_service_radius_km integer,
  p_avatar_url text DEFAULT NULL
)
RETURNS public.worker_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.worker_profiles%ROWTYPE;
  v_area_id uuid;
  v_completion integer := 40;
  v_result public.worker_profiles%ROWTYPE;
  v_rounded_lat double precision;
  v_rounded_lng double precision;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Round coordinates to ~1.1km precision so exact worker home address is never stored/exposed
  v_rounded_lat := CASE WHEN p_approx_lat IS NOT NULL THEN round(p_approx_lat::numeric, 2)::double precision ELSE NULL END;
  v_rounded_lng := CASE WHEN p_approx_lng IS NOT NULL THEN round(p_approx_lng::numeric, 2)::double precision ELSE NULL END;

  SELECT id INTO v_area_id
  FROM public.service_areas
  WHERE lower(city) = lower(trim(p_working_city)) AND is_active = true
  LIMIT 1;

  IF p_bio IS NOT NULL AND char_length(trim(p_bio)) >= 15 THEN v_completion := v_completion + 15; END IF;
  IF array_length(p_skills, 1) > 0 THEN v_completion := v_completion + 15; END IF;
  IF p_avatar_url IS NOT NULL THEN v_completion := v_completion + 15; END IF;
  IF p_working_pin_code IS NOT NULL THEN v_completion := v_completion + 15; END IF;
  v_completion := LEAST(100, v_completion);

  PERFORM set_config('workdo.trusted_rpc', 'on', true);

  SELECT * INTO v_existing FROM public.worker_profiles WHERE user_id = v_uid;

  IF NOT FOUND THEN
    INSERT INTO public.worker_profiles (
      user_id, display_name, avatar_url, bio, experience_years,
      skills, languages, service_area_id, working_locality, working_city,
      working_state, working_pin_code, approx_lat, approx_lng,
      service_radius_km, verification_status, profile_completion_pct
    ) VALUES (
      v_uid, trim(p_display_name), p_avatar_url, COALESCE(p_bio, ''),
      p_experience_years, COALESCE(p_skills, '{}'), COALESCE(p_languages, '{English}'),
      v_area_id, COALESCE(trim(p_working_locality), ''), trim(p_working_city),
      trim(p_working_state), p_working_pin_code, v_rounded_lat, v_rounded_lng,
      GREATEST(1, LEAST(100, p_service_radius_km)), 'pending', v_completion
    ) RETURNING * INTO v_result;
  ELSE
    UPDATE public.worker_profiles SET
      display_name = trim(p_display_name),
      avatar_url = COALESCE(p_avatar_url, avatar_url),
      bio = COALESCE(p_bio, bio),
      experience_years = p_experience_years,
      skills = COALESCE(p_skills, skills),
      languages = COALESCE(p_languages, languages),
      service_area_id = COALESCE(v_area_id, service_area_id),
      working_locality = COALESCE(trim(p_working_locality), working_locality),
      working_city = trim(p_working_city),
      working_state = trim(p_working_state),
      working_pin_code = COALESCE(p_working_pin_code, working_pin_code),
      approx_lat = COALESCE(v_rounded_lat, approx_lat),
      approx_lng = COALESCE(v_rounded_lng, approx_lng),
      service_radius_km = GREATEST(1, LEAST(100, p_service_radius_km)),
      verification_status = CASE
        WHEN verification_status = 'rejected' THEN 'pending'::public.verification_status
        ELSE verification_status
      END,
      profile_completion_pct = v_completion
    WHERE user_id = v_uid
    RETURNING * INTO v_result;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'worker')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.match_nearby_workers(
  p_category_id uuid,
  p_city text,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_min_experience integer DEFAULT 0,
  p_min_rating numeric DEFAULT 0,
  p_online_only boolean DEFAULT false,
  p_limit integer DEFAULT 30
)
RETURNS TABLE (
  worker_id uuid,
  display_name text,
  avatar_url text,
  bio text,
  experience_years integer,
  skills text[],
  languages text[],
  working_locality text,
  working_city text,
  service_radius_km integer,
  is_online boolean,
  verification_status public.verification_status,
  avg_rating numeric,
  total_reviews integer,
  total_completed_jobs integer,
  distance_km double precision,
  starting_price_paise bigint,
  pricing_type public.pricing_type
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    wp.user_id AS worker_id,
    wp.display_name,
    wp.avatar_url,
    wp.bio,
    wp.experience_years,
    wp.skills,
    wp.languages,
    wp.working_locality,
    wp.working_city,
    wp.service_radius_km,
    wp.is_online,
    wp.verification_status,
    wp.avg_rating,
    wp.total_reviews,
    wp.total_completed_jobs,
    CASE
      WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL AND wp.approx_lat IS NOT NULL AND wp.approx_lng IS NOT NULL
      THEN round(public.calculate_distance_km(p_lat, p_lng, wp.approx_lat, wp.approx_lng)::numeric, 1)::double precision
      ELSE NULL
    END AS distance_km,
    MIN(COALESCE(ws.fixed_price_paise, ws.min_estimate_paise, ws.visit_fee_paise)) AS starting_price_paise,
    (ARRAY_AGG(ws.pricing_type ORDER BY ws.created_at ASC))[1] AS pricing_type
  FROM public.worker_profiles wp
  JOIN public.users u ON u.id = wp.user_id AND u.account_status = 'active'
  JOIN public.worker_services ws ON ws.worker_id = wp.user_id AND ws.is_active = true
  WHERE wp.verification_status = 'approved'
    AND (p_category_id IS NULL OR ws.category_id = p_category_id)
    AND (p_city IS NULL OR trim(p_city) = '' OR lower(wp.working_city) = lower(trim(p_city)))
    AND wp.experience_years >= COALESCE(p_min_experience, 0)
    AND wp.avg_rating >= COALESCE(p_min_rating, 0)
    AND (NOT p_online_only OR wp.is_online = true)
    AND (
      p_lat IS NULL OR p_lng IS NULL OR wp.approx_lat IS NULL OR wp.approx_lng IS NULL
      OR public.calculate_distance_km(p_lat, p_lng, wp.approx_lat, wp.approx_lng) <= wp.service_radius_km
    )
  GROUP BY wp.user_id
  ORDER BY
    wp.is_online DESC,
    distance_km ASC NULLS LAST,
    wp.avg_rating DESC,
    wp.experience_years DESC
  LIMIT GREATEST(1, LEAST(50, COALESCE(p_limit, 30)));
$$;

-- ============================================================================
-- 6. SERVICE REQUESTS & CONCURRENCY-SAFE BOOKING ENGINE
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

  -- Idempotency guard against duplicate requests
  SELECT * INTO v_existing
  FROM public.service_requests
  WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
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
    SELECT * INTO v_ws FROM public.worker_services WHERE id = p_worker_service_id AND is_active = true;
    IF FOUND THEN
      v_pricing_type := v_ws.pricing_type;
      v_fixed_paise := v_ws.fixed_price_paise;
    END IF;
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

  -- Queue DB-backed notifications for matched workers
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

-- Helper to create a confirmed booking from an accepted request or quote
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
    v_fin.tax_paise, v_fin.total_paise, v_fin.worker_net_paise, v_otp_hash, v_otp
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
    COALESCE(v_priv.full_address_json, '{}'::jsonb), v_phone_masked, v_otp
  );

  INSERT INTO public.booking_events (booking_id, previous_status, new_status, actor_id, actor_role, note)
  VALUES (v_booking.id, 'REQUESTED', 'CONFIRMED', p_actor_id, p_actor_role, 'Booking confirmed');

  INSERT INTO public.booking_messages (booking_id, sender_id, message_type, body)
  VALUES (v_booking.id, p_actor_id, 'system', 'Booking ' || v_booking_num || ' is confirmed. You can coordinate details here.');

  RETURN v_booking;
END;
$$;

-- Concurrency-safe acceptance of fixed-price service request by a matched/approved worker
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_wp FROM public.worker_profiles WHERE user_id = v_uid;
  IF NOT FOUND OR v_wp.verification_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved workers can accept service requests';
  END IF;

  -- Row lock prevents two workers from accepting the same request simultaneously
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

-- Reject a service request as a worker (does not close request for other matched workers)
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

-- Submit initial quotation or additional-work addendum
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_wp FROM public.worker_profiles WHERE user_id = v_uid;
  IF NOT FOUND OR v_wp.verification_status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved workers can submit quotations';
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

-- Customer accepts or declines a quotation (atomic conversion to CONFIRMED booking)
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

-- Strict Booking State Machine transition RPC
CREATE OR REPLACE FUNCTION public.transition_booking_status(
  p_booking_id uuid,
  p_new_status public.booking_status,
  p_note text DEFAULT NULL,
  p_otp text DEFAULT NULL,
  p_reschedule_date date DEFAULT NULL,
  p_reschedule_slot text DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_prev_status public.booking_status;
  v_actor_role public.user_role;
  v_is_admin boolean := public.is_admin();
  v_allowed boolean := false;
  v_otp_hash text;
  v_notify_user uuid;
  v_notify_title text;
  v_notify_body text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;
  v_prev_status := v_booking.status;

  IF v_is_admin THEN
    v_actor_role := 'admin';
  ELSIF v_booking.customer_id = v_uid THEN
    v_actor_role := 'customer';
  ELSIF v_booking.worker_id = v_uid THEN
    v_actor_role := 'worker';
  ELSE
    RAISE EXCEPTION 'Not authorized for this booking';
  END IF;

  IF v_booking.status = p_new_status THEN
    -- Handle explicit rescheduling while remaining in CONFIRMED
    IF p_new_status = 'CONFIRMED' AND p_reschedule_date IS NOT NULL AND p_reschedule_slot IS NOT NULL
       AND v_booking.status = 'CONFIRMED' THEN
      PERFORM set_config('workdo.trusted_rpc', 'on', true);
      UPDATE public.bookings
      SET scheduled_date = p_reschedule_date, scheduled_slot = p_reschedule_slot
      WHERE id = v_booking.id
      RETURNING * INTO v_booking;

      INSERT INTO public.booking_events (booking_id, previous_status, new_status, actor_id, actor_role, note, metadata_json)
      VALUES (
        v_booking.id, 'CONFIRMED', 'CONFIRMED', v_uid, v_actor_role,
        COALESCE(p_note, 'Booking rescheduled'),
        jsonb_build_object('scheduled_date', p_reschedule_date, 'scheduled_slot', p_reschedule_slot)
      );
      RETURN v_booking;
    END IF;
    RAISE EXCEPTION 'Booking is already in status %', p_new_status;
  END IF;

  -- State Transition Matrix
  CASE v_booking.status
    WHEN 'REQUESTED' THEN
      v_allowed := (
        (p_new_status = 'QUOTE_RECEIVED' AND v_actor_role IN ('worker', 'admin')) OR
        (p_new_status = 'CONFIRMED' AND v_actor_role IN ('customer', 'worker', 'admin')) OR
        (p_new_status = 'CANCELLED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'QUOTE_RECEIVED' THEN
      v_allowed := (
        (p_new_status = 'CONFIRMED' AND v_actor_role IN ('customer', 'admin')) OR
        (p_new_status = 'CANCELLED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'CONFIRMED' THEN
      v_allowed := (
        (p_new_status = 'WORKER_EN_ROUTE' AND v_actor_role IN ('worker', 'admin')) OR
        (p_new_status = 'CANCELLED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'WORKER_EN_ROUTE' THEN
      v_allowed := (
        (p_new_status = 'ARRIVED' AND v_actor_role IN ('worker', 'admin')) OR
        (p_new_status = 'CANCELLED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'ARRIVED' THEN
      v_allowed := (
        (p_new_status = 'IN_PROGRESS' AND v_actor_role IN ('worker', 'admin')) OR
        (p_new_status = 'CANCELLED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'IN_PROGRESS' THEN
      v_allowed := (
        (p_new_status = 'AWAITING_CUSTOMER_CONFIRMATION' AND v_actor_role IN ('worker', 'admin')) OR
        (p_new_status = 'DISPUTED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'AWAITING_CUSTOMER_CONFIRMATION' THEN
      v_allowed := (
        (p_new_status = 'COMPLETED' AND v_actor_role IN ('customer', 'admin')) OR
        (p_new_status = 'DISPUTED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'COMPLETED' THEN
      v_allowed := (
        (p_new_status = 'DISPUTED' AND v_actor_role IN ('customer', 'worker', 'admin'))
      );
    WHEN 'DISPUTED' THEN
      v_allowed := (
        (p_new_status IN ('COMPLETED', 'CANCELLED') AND v_actor_role = 'admin')
      );
    ELSE
      v_allowed := false;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid booking transition from % to % for role %', v_booking.status, p_new_status, v_actor_role;
  END IF;

  -- Completion verification when transitioning to COMPLETED
  IF p_new_status = 'COMPLETED' AND v_actor_role = 'customer' THEN
    IF p_otp IS NOT NULL AND trim(p_otp) <> '' THEN
      v_otp_hash := encode(digest(trim(p_otp), 'sha256'), 'hex');
      IF v_booking.completion_otp_hash IS NOT NULL AND v_otp_hash <> v_booking.completion_otp_hash THEN
        RAISE EXCEPTION 'Invalid completion confirmation OTP';
      END IF;
    END IF;
  END IF;

  PERFORM set_config('workdo.trusted_rpc', 'on', true);

  UPDATE public.bookings SET
    status = p_new_status,
    completion_confirmed_at = CASE WHEN p_new_status = 'COMPLETED' THEN now() ELSE completion_confirmed_at END,
    completion_confirmed_by = CASE WHEN p_new_status = 'COMPLETED' THEN v_uid ELSE completion_confirmed_by END,
    cancelled_by = CASE WHEN p_new_status = 'CANCELLED' THEN v_uid ELSE cancelled_by END,
    cancellation_reason = CASE WHEN p_new_status = 'CANCELLED' THEN COALESCE(p_note, cancellation_reason) ELSE cancellation_reason END
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  INSERT INTO public.booking_events (booking_id, previous_status, new_status, actor_id, actor_role, note)
  VALUES (v_booking.id, v_prev_status, v_booking.status, v_uid, v_actor_role, p_note);

  INSERT INTO public.booking_messages (booking_id, sender_id, message_type, body)
  VALUES (
    v_booking.id,
    v_uid,
    'system',
    'Status updated from ' || v_prev_status::text || ' to ' || v_booking.status::text ||
    CASE WHEN p_note IS NOT NULL AND trim(p_note) <> '' THEN ': ' || trim(p_note) ELSE '' END
  );

  IF p_new_status = 'COMPLETED' THEN
    UPDATE public.worker_profiles
    SET total_completed_jobs = total_completed_jobs + 1
    WHERE user_id = v_booking.worker_id;
  END IF;

  -- Queue DB-backed notification to the counterparty
  IF v_actor_role = 'worker' THEN
    v_notify_user := v_booking.customer_id;
  ELSE
    v_notify_user := v_booking.worker_id;
  END IF;

  v_notify_title := CASE p_new_status
    WHEN 'WORKER_EN_ROUTE' THEN 'Professional is on the way'
    WHEN 'ARRIVED' THEN 'Professional has arrived'
    WHEN 'IN_PROGRESS' THEN 'Work is in progress'
    WHEN 'AWAITING_CUSTOMER_CONFIRMATION' THEN 'Please confirm job completion'
    WHEN 'COMPLETED' THEN 'Job completed'
    WHEN 'CANCELLED' THEN 'Booking cancelled'
    WHEN 'DISPUTED' THEN 'Booking marked as disputed'
    ELSE 'Booking updated'
  END;

  v_notify_body := 'Booking ' || v_booking.booking_number || ' is now ' || replace(p_new_status::text, '_', ' ');

  INSERT INTO public.notifications (user_id, type, title, body, data_json)
  VALUES (
    v_notify_user,
    lower(p_new_status::text),
    v_notify_title,
    v_notify_body,
    jsonb_build_object('booking_id', v_booking.id, 'status', v_booking.status)
  );

  RETURN v_booking;
END;
$$;

-- Submit genuine customer review only after COMPLETED status
CREATE OR REPLACE FUNCTION public.submit_booking_review(
  p_booking_id uuid,
  p_rating smallint,
  p_comment text
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_review public.reviews%ROWTYPE;
  v_avg numeric(3,2);
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND OR v_booking.customer_id <> v_uid THEN
    RAISE EXCEPTION 'Booking not found for customer';
  END IF;

  IF v_booking.status <> 'COMPLETED' THEN
    RAISE EXCEPTION 'Reviews can only be submitted after booking completion';
  END IF;

  INSERT INTO public.reviews (booking_id, customer_id, worker_id, rating, comment)
  VALUES (p_booking_id, v_uid, v_booking.worker_id, p_rating, COALESCE(trim(p_comment), ''))
  RETURNING * INTO v_review;

  SELECT COALESCE(round(avg(rating)::numeric, 2), 0.00), count(*)::integer
  INTO v_avg, v_count
  FROM public.reviews
  WHERE worker_id = v_booking.worker_id;

  PERFORM set_config('workdo.trusted_rpc', 'on', true);
  UPDATE public.worker_profiles
  SET avg_rating = v_avg, total_reviews = v_count
  WHERE user_id = v_booking.worker_id;

  RETURN v_review;
END;
$$;

-- Raise dispute & transition booking to DISPUTED
CREATE OR REPLACE FUNCTION public.raise_booking_dispute(
  p_booking_id uuid,
  p_reason_code text,
  p_description text,
  p_evidence_urls text[] DEFAULT '{}'
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_dispute public.disputes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (v_booking.customer_id <> v_uid AND v_booking.worker_id <> v_uid) THEN
    RAISE EXCEPTION 'Only booking participants can raise a dispute';
  END IF;

  IF v_booking.status NOT IN ('IN_PROGRESS', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED') THEN
    RAISE EXCEPTION 'Cannot raise dispute in current booking status: %', v_booking.status;
  END IF;

  INSERT INTO public.disputes (booking_id, raised_by, reason_code, description, evidence_urls)
  VALUES (p_booking_id, v_uid, p_reason_code, trim(p_description), COALESCE(p_evidence_urls, '{}'))
  RETURNING * INTO v_dispute;

  PERFORM public.transition_booking_status(p_booking_id, 'DISPUTED', 'Dispute raised: ' || p_reason_code);

  RETURN v_dispute;
END;
$$;

-- Expiry sweep for open requests & pending quotes
CREATE OR REPLACE FUNCTION public.sweep_expired_requests_and_quotes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
  v_q integer := 0;
BEGIN
  UPDATE public.service_requests
  SET status = 'expired'
  WHERE status IN ('open', 'quoted') AND expires_at < now();
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.worker_quotes
  SET status = 'expired'
  WHERE status IN ('pending', 'additional_pending') AND expires_at < now();
  GET DIAGNOSTICS v_q = ROW_COUNT;

  RETURN v_count + v_q;
END;
$$;

