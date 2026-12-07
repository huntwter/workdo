-- Workdo PostgreSQL Schema Migration 0002
-- Core Marketplace Tables (all monetary values stored in integer paise)

-- 1. Users (1:1 mirror of auth.users with India-first phone constraints)
CREATE TABLE public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text UNIQUE CHECK (phone IS NULL OR phone ~ '^\+91[6-9][0-9]{9}$'),
  account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'deletion_requested', 'deleted')),
  deletion_requested_at timestamptz,
  deletion_reason text,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. User Profiles
CREATE TABLE public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text,
  avatar_url text,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi')),
  active_role_mode public.user_role NOT NULL DEFAULT 'customer'
    CHECK (active_role_mode IN ('customer', 'worker')),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. User Roles (strict backend-controlled RBAC)
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL,
  granted_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

-- 4. Service Areas (admin-managed cities & service zones)
CREATE TABLE public.service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city text NOT NULL,
  state text NOT NULL,
  area_name text NOT NULL,
  pin_code_prefix text NOT NULL CHECK (pin_code_prefix ~ '^[1-9][0-9]{2,5}$'),
  center_lat double precision NOT NULL,
  center_lng double precision NOT NULL,
  radius_km integer NOT NULL DEFAULT 25 CHECK (radius_km BETWEEN 1 AND 150),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (city, area_name)
);

-- 5. Customer Addresses (private to customer; shared only post-confirmation)
CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home' CHECK (char_length(label) BETWEEN 1 AND 40),
  recipient_name text,
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+91[6-9][0-9]{9}$'),
  address_line1 text NOT NULL CHECK (char_length(trim(address_line1)) >= 3),
  address_line2 text,
  landmark text,
  locality text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  pin_code text NOT NULL CHECK (pin_code ~ '^[1-9][0-9]{5}$'),
  latitude double precision,
  longitude double precision,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Worker Profiles (never exposes exact residential street address)
CREATE TABLE public.worker_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) >= 2),
  avatar_url text,
  bio text NOT NULL DEFAULT '',
  experience_years integer NOT NULL DEFAULT 0 CHECK (experience_years BETWEEN 0 AND 70),
  skills text[] NOT NULL DEFAULT '{}',
  languages text[] NOT NULL DEFAULT '{English}',
  service_area_id uuid REFERENCES public.service_areas(id),
  working_locality text NOT NULL DEFAULT '',
  working_city text NOT NULL,
  working_state text NOT NULL,
  working_pin_code text CHECK (working_pin_code IS NULL OR working_pin_code ~ '^[1-9][0-9]{5}$'),
  -- Approximate hub coordinates (rounded area center, never home door coordinates)
  approx_lat double precision,
  approx_lng double precision,
  service_radius_km integer NOT NULL DEFAULT 10 CHECK (service_radius_km BETWEEN 1 AND 100),
  is_online boolean NOT NULL DEFAULT false,
  last_online_at timestamptz,
  verification_status public.verification_status NOT NULL DEFAULT 'pending',
  verification_notes text,
  verified_at timestamptz,
  verified_by uuid REFERENCES public.users(id),
  avg_rating numeric(3,2) NOT NULL DEFAULT 0.00 CHECK (avg_rating BETWEEN 0 AND 5),
  total_reviews integer NOT NULL DEFAULT 0 CHECK (total_reviews >= 0),
  total_completed_jobs integer NOT NULL DEFAULT 0 CHECK (total_completed_jobs >= 0),
  profile_completion_pct integer NOT NULL DEFAULT 0 CHECK (profile_completion_pct BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Worker Documents (private KYC / skill certificates; strict RLS + private storage)
CREATE TABLE public.worker_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('government_id', 'trade_certificate', 'police_verification', 'selfie_kyc', 'other')),
  document_number_masked text,
  storage_path text NOT NULL,
  status public.verification_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.users(id),
  reviewed_at timestamptz,
  reviewer_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Service Categories
CREATE TABLE public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  icon_name text NOT NULL DEFAULT 'construct-outline',
  description text NOT NULL DEFAULT '',
  default_pricing_type public.pricing_type NOT NULL DEFAULT 'quotation',
  base_visit_fee_paise bigint NOT NULL DEFAULT 19900 CHECK (base_visit_fee_paise >= 0),
  starting_price_paise bigint NOT NULL DEFAULT 29900 CHECK (starting_price_paise >= 0),
  is_popular boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Worker Services (pricing & offerings per worker)
CREATE TABLE public.worker_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  description text NOT NULL DEFAULT '',
  pricing_type public.pricing_type NOT NULL DEFAULT 'quotation',
  fixed_price_paise bigint CHECK (fixed_price_paise IS NULL OR fixed_price_paise >= 0),
  visit_fee_paise bigint NOT NULL DEFAULT 0 CHECK (visit_fee_paise >= 0),
  min_estimate_paise bigint CHECK (min_estimate_paise IS NULL OR min_estimate_paise >= 0),
  estimated_duration_mins integer DEFAULT 60 CHECK (estimated_duration_mins IS NULL OR estimated_duration_mins BETWEEN 15 AND 1440),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (worker_id, category_id, title),
  CHECK (
    (pricing_type = 'fixed' AND fixed_price_paise IS NOT NULL AND fixed_price_paise > 0)
    OR (pricing_type = 'quotation')
  )
);

-- 10. Worker Availability (weekly schedule)
CREATE TABLE public.worker_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time NOT NULL DEFAULT '08:00:00',
  end_time time NOT NULL DEFAULT '20:00:00',
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (worker_id, day_of_week),
  CHECK (end_time > start_time)
);

-- 11. Service Requests (does NOT contain full customer street address directly)
CREATE TABLE public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  worker_service_id uuid REFERENCES public.worker_services(id) ON DELETE SET NULL,
  preferred_worker_id uuid REFERENCES public.worker_profiles(user_id) ON DELETE SET NULL,
  address_id uuid REFERENCES public.customer_addresses(id) ON DELETE SET NULL,
  public_area_label text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  pin_code text NOT NULL CHECK (pin_code ~ '^[1-9][0-9]{5}$'),
  approx_lat double precision,
  approx_lng double precision,
  problem_description text NOT NULL CHECK (char_length(trim(problem_description)) >= 5),
  photo_urls text[] NOT NULL DEFAULT '{}',
  preferred_date date NOT NULL,
  preferred_slot text NOT NULL,
  pricing_type public.pricing_type NOT NULL DEFAULT 'quotation',
  quoted_fixed_paise bigint CHECK (quoted_fixed_paise IS NULL OR quoted_fixed_paise >= 0),
  status public.service_request_status NOT NULL DEFAULT 'open',
  matched_worker_ids uuid[] NOT NULL DEFAULT '{}',
  rejected_worker_ids uuid[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Private full-address storage for service requests (strictly customer + admin only)
CREATE TABLE public.service_request_private_addresses (
  request_id uuid PRIMARY KEY REFERENCES public.service_requests(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  full_address_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Bookings (core transactional entity)
CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number text NOT NULL UNIQUE,
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE RESTRICT,
  active_quote_id uuid,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  worker_service_id uuid REFERENCES public.worker_services(id) ON DELETE SET NULL,
  status public.booking_status NOT NULL DEFAULT 'REQUESTED',
  payment_status public.payment_status NOT NULL DEFAULT 'unpaid',
  pricing_type public.pricing_type NOT NULL DEFAULT 'quotation',
  public_area_label text NOT NULL,
  city text NOT NULL,
  pin_code text NOT NULL CHECK (pin_code ~ '^[1-9][0-9]{5}$'),
  scheduled_date date NOT NULL,
  scheduled_slot text NOT NULL,
  labour_paise bigint NOT NULL DEFAULT 0 CHECK (labour_paise >= 0),
  visit_fee_paise bigint NOT NULL DEFAULT 0 CHECK (visit_fee_paise >= 0),
  materials_paise bigint NOT NULL DEFAULT 0 CHECK (materials_paise >= 0),
  additional_paise bigint NOT NULL DEFAULT 0 CHECK (additional_paise >= 0),
  subtotal_paise bigint NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  commission_rate_bps integer NOT NULL DEFAULT 800 CHECK (commission_rate_bps BETWEEN 0 AND 5000),
  commission_paise bigint NOT NULL DEFAULT 0 CHECK (commission_paise >= 0),
  payment_fee_paise bigint NOT NULL DEFAULT 0 CHECK (payment_fee_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise bigint NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  worker_net_paise bigint NOT NULL DEFAULT 0 CHECK (worker_net_paise >= 0),
  completion_otp_hash text,
  completion_otp_last4 text,
  completion_confirmed_at timestamptz,
  completion_confirmed_by uuid REFERENCES public.users(id),
  cancelled_by uuid REFERENCES public.users(id),
  cancellation_reason text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Private full address + completion secrets unlocked for assigned worker ONLY after booking CONFIRMED
CREATE TABLE public.booking_private_details (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE CASCADE,
  full_address_json jsonb NOT NULL,
  customer_phone_masked text,
  completion_otp_plain text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 13. Worker Quotes (initial quotations + additional-work approvals)
CREATE TABLE public.worker_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE CASCADE,
  is_additional_work boolean NOT NULL DEFAULT false,
  labour_paise bigint NOT NULL DEFAULT 0 CHECK (labour_paise >= 0),
  visit_fee_paise bigint NOT NULL DEFAULT 0 CHECK (visit_fee_paise >= 0),
  materials_paise bigint NOT NULL DEFAULT 0 CHECK (materials_paise >= 0),
  additional_paise bigint NOT NULL DEFAULT 0 CHECK (additional_paise >= 0),
  total_paise bigint NOT NULL GENERATED ALWAYS AS (
    labour_paise + visit_fee_paise + materials_paise + additional_paise
  ) STORED,
  notes text NOT NULL DEFAULT '',
  proposed_date date,
  proposed_slot text,
  status public.quote_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '12 hours'),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_active_quote_fk
  FOREIGN KEY (active_quote_id) REFERENCES public.worker_quotes(id) ON DELETE SET NULL;

-- 14. Booking Events (immutable state transition audit trail)
CREATE TABLE public.booking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  previous_status public.booking_status,
  new_status public.booking_status NOT NULL,
  actor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  actor_role public.user_role,
  note text,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 15. Booking Messages (real-time participant chat + system updates)
CREATE TABLE public.booking_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  message_type text NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'system', 'image')),
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  attachment_url text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 16. Platform Fee Configs (admin-configurable commission & fee rules)
CREATE TABLE public.platform_fee_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.service_categories(id) ON DELETE CASCADE,
  commission_bps integer NOT NULL DEFAULT 800 CHECK (commission_bps BETWEEN 0 AND 4000),
  payment_fee_bps integer NOT NULL DEFAULT 0 CHECK (payment_fee_bps BETWEEN 0 AND 1000),
  tax_bps integer NOT NULL DEFAULT 0 CHECK (tax_bps BETWEEN 0 AND 3000),
  min_commission_paise bigint NOT NULL DEFAULT 0 CHECK (min_commission_paise >= 0),
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 17. Payment Orders
CREATE TABLE public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'sandbox')),
  mode public.payment_mode NOT NULL DEFAULT 'sandbox',
  provider_order_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  receipt text NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'attempted', 'paid', 'failed', 'expired')),
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 18. Payment Transactions (read-only for customers & workers; server-side writes only)
CREATE TABLE public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_order_id uuid NOT NULL REFERENCES public.payment_orders(id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'razorpay',
  mode public.payment_mode NOT NULL DEFAULT 'sandbox',
  provider_payment_id text UNIQUE,
  provider_signature text,
  method text NOT NULL DEFAULT 'upi' CHECK (method IN ('upi', 'card', 'netbanking', 'wallet', 'sandbox')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  gateway_fee_paise bigint NOT NULL DEFAULT 0 CHECK (gateway_fee_paise >= 0),
  status text NOT NULL CHECK (status IN ('authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  failure_reason text,
  raw_event_id text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent webhook log
CREATE TABLE public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'razorpay',
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  signature_valid boolean NOT NULL,
  payload_json jsonb NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

-- 19. Worker Settlements (server-generated; read-only for workers)
CREATE TABLE public.worker_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  payment_transaction_id uuid REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  gross_paise bigint NOT NULL CHECK (gross_paise >= 0),
  commission_paise bigint NOT NULL CHECK (commission_paise >= 0),
  payment_charge_paise bigint NOT NULL DEFAULT 0 CHECK (payment_charge_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  net_payable_paise bigint NOT NULL CHECK (net_payable_paise >= 0),
  status public.settlement_status NOT NULL DEFAULT 'pending',
  payout_mode text NOT NULL DEFAULT 'bank_manual',
  payout_reference text,
  notes text,
  settled_by uuid REFERENCES public.users(id),
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (net_payable_paise = GREATEST(0, gross_paise - commission_paise - payment_charge_paise - tax_paise))
);

-- 20. Refunds
CREATE TABLE public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_transaction_id uuid NOT NULL REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES public.users(id),
  processed_by uuid REFERENCES public.users(id),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  reason text NOT NULL,
  provider_refund_id text UNIQUE,
  status public.refund_status NOT NULL DEFAULT 'requested',
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 21. Reviews (1 genuine review per COMPLETED booking)
CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  worker_id uuid NOT NULL REFERENCES public.worker_profiles(user_id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 22. Disputes
CREATE TABLE public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  raised_by uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reason_code text NOT NULL CHECK (reason_code IN (
    'incomplete_work', 'overcharged', 'no_show', 'quality_issue', 'damage', 'behaviour', 'other'
  )),
  description text NOT NULL CHECK (char_length(trim(description)) >= 10),
  evidence_urls text[] NOT NULL DEFAULT '{}',
  status public.dispute_status NOT NULL DEFAULT 'open',
  resolution_notes text,
  resolved_by uuid REFERENCES public.users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 23. Notifications (database-backed + push delivery status)
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  data_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  channel text NOT NULL DEFAULT 'push' CHECK (channel IN ('push', 'in_app')),
  delivery_status public.notification_delivery_status NOT NULL DEFAULT 'queued',
  provider_ticket_id text,
  provider_error text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Device Expo push tokens
CREATE TABLE public.user_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL UNIQUE,
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 24. Support Tickets
CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('booking', 'payment', 'account', 'safety', 'other')),
  subject text NOT NULL CHECK (char_length(trim(subject)) >= 3),
  description text NOT NULL CHECK (char_length(trim(description)) >= 10),
  status public.ticket_status NOT NULL DEFAULT 'open',
  admin_notes text,
  assigned_admin_id uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 25. Admin Audit Logs (append-only immutable trail of sensitive admin actions)
CREATE TABLE public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_table text NOT NULL,
  target_id text NOT NULL,
  before_json jsonb,
  after_json jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Attach updated_at triggers
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'users', 'user_profiles', 'service_areas', 'customer_addresses',
    'worker_profiles', 'worker_documents', 'service_categories',
    'worker_services', 'worker_availability', 'service_requests',
    'bookings', 'booking_private_details', 'worker_quotes',
    'platform_fee_configs', 'payment_orders', 'payment_transactions',
    'worker_settlements', 'refunds', 'reviews', 'disputes', 'support_tickets'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl, tbl
    );
  END LOOP;
END $$;

