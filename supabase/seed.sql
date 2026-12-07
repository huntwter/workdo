-- Workdo Development Seed Data (LOCAL / STAGING DEV USE ONLY)
-- Do NOT import fabricated customer reviews or unverified badges into production.
-- Note: In local Supabase dev (`supabase start`), auth.users rows are created with known UUIDs
-- so developers can test Customer, Worker, and Admin flows end-to-end.

DO $$
DECLARE
  v_admin_id uuid := '11111111-1111-4111-8111-111111111101';
  v_cust_id uuid := '22222222-2222-4222-8222-222222222201';
  v_worker1_id uuid := '33333333-3333-4333-8333-333333333301';
  v_worker2_id uuid := '33333333-3333-4333-8333-333333333302';
  v_worker3_id uuid := '33333333-3333-4333-8333-333333333303';
  v_cat_plumber uuid;
  v_cat_elec uuid;
  v_cat_ac uuid;
  v_area_blr uuid;
BEGIN
  -- Create local development auth users only if absent
  INSERT INTO auth.users (id, instance_id, aud, role, email, phone, encrypted_password, email_confirmed_at, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@workdo.dev', '+919000000001', crypt('WorkdoDevAdmin!2026', gen_salt('bf')), now(), now(), '{"provider":"phone","providers":["phone","email"]}', '{"full_name":"Workdo Operations Admin"}', now(), now()),
    (v_cust_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '+919876543210', NULL, NULL, now(), '{"provider":"phone","providers":["phone"]}', '{"full_name":"Aarav Sharma"}', now(), now()),
    (v_worker1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '+919876543211', NULL, NULL, now(), '{"provider":"phone","providers":["phone"]}', '{"full_name":"Rajesh Kumar"}', now(), now()),
    (v_worker2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '+919876543212', NULL, NULL, now(), '{"provider":"phone","providers":["phone"]}', '{"full_name":"Suresh Nair"}', now(), now()),
    (v_worker3_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '+919876543213', NULL, NULL, now(), '{"provider":"phone","providers":["phone"]}', '{"full_name":"Vikram Patil"}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Grant admin role explicitly to dev admin account
  INSERT INTO public.user_roles (user_id, role, granted_by)
  VALUES (v_admin_id, 'admin', v_admin_id)
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Grant worker role to dev workers
  INSERT INTO public.user_roles (user_id, role, granted_by)
  VALUES
    (v_worker1_id, 'worker', v_admin_id),
    (v_worker2_id, 'worker', v_admin_id),
    (v_worker3_id, 'worker', v_admin_id)
  ON CONFLICT (user_id, role) DO NOTHING;

  SELECT id INTO v_cat_plumber FROM public.service_categories WHERE slug = 'plumber';
  SELECT id INTO v_cat_elec FROM public.service_categories WHERE slug = 'electrician';
  SELECT id INTO v_cat_ac FROM public.service_categories WHERE slug = 'ac-technician';
  SELECT id INTO v_area_blr FROM public.service_areas WHERE city = 'Bengaluru' LIMIT 1;

  -- Saved address for dev customer
  INSERT INTO public.customer_addresses (customer_id, label, address_line1, locality, city, state, pin_code, latitude, longitude, is_default)
  VALUES (v_cust_id, 'Home', 'Flat 304, Palm Grove Residency, 12th Main', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9784, 77.6408, true)
  ON CONFLICT DO NOTHING;

  PERFORM set_config('workdo.trusted_rpc', 'on', true);

  -- Two approved workers + one pending worker waiting in admin queue
  INSERT INTO public.worker_profiles (
    user_id, display_name, bio, experience_years, skills, languages,
    service_area_id, working_locality, working_city, working_state, working_pin_code,
    approx_lat, approx_lng, service_radius_km, is_online, verification_status,
    verified_at, verified_by, profile_completion_pct
  ) VALUES
    (v_worker1_id, 'Rajesh Kumar', 'Licensed residential plumber specializing in concealed leaks, bathroom fittings, and motor repairs.', 7, ARRAY['Leak Detection', 'Pipe Fitting', 'Water Motor'], ARRAY['English', 'Hindi', 'Kannada'], v_area_blr, 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.98, 77.64, 12, true, 'approved', now(), v_admin_id, 100),
    (v_worker2_id, 'Suresh Nair', 'Certified domestic electrician for MCB panels, inverter wiring, ceiling fans, and surge protection.', 9, ARRAY['MCB & Wiring', 'Inverter Setup', 'Appliance Points'], ARRAY['English', 'Malayalam', 'Kannada'], v_area_blr, 'Koramangala', 'Bengaluru', 'Karnataka', '560034', 12.93, 77.62, 15, true, 'approved', now(), v_admin_id, 100),
    (v_worker3_id, 'Vikram Patil', 'Split and window AC servicing, copper piping, and compressor diagnostics.', 4, ARRAY['AC Gas Refill', 'Deep Jet Wash'], ARRAY['English', 'Hindi', 'Marathi'], v_area_blr, 'HSR Layout', 'Bengaluru', 'Karnataka', '560102', 12.91, 77.64, 10, false, 'pending', NULL, NULL, 85)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.worker_services (worker_id, category_id, title, description, pricing_type, fixed_price_paise, visit_fee_paise, min_estimate_paise, estimated_duration_mins)
  VALUES
    (v_worker1_id, v_cat_plumber, 'Tap, Mixer & Pipe Leak Inspection', 'Includes full inspection and minor washer replacement; parts extra after approval.', 'quotation', NULL, 14900, 29900, 60),
    (v_worker2_id, v_cat_elec, 'Switchboard & MCB Repair (Standard)', 'Single room switchboard, socket replacement, or MCB trip diagnosis.', 'fixed', 34900, 0, NULL, 45),
    (v_worker3_id, v_cat_ac, 'Split AC Foam Jet Servicing', 'Indoor & outdoor unit jet wash with filter cleaning and cooling check.', 'fixed', 59900, 0, NULL, 60)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.worker_availability (worker_id, day_of_week, start_time, end_time, is_available)
  SELECT w.id, d.day, '08:00:00'::time, '20:00:00'::time, true
  FROM (VALUES (v_worker1_id), (v_worker2_id), (v_worker3_id)) AS w(id)
  CROSS JOIN (VALUES (1), (2), (3), (4), (5), (6)) AS d(day)
  ON CONFLICT (worker_id, day_of_week) DO NOTHING;
END $$;

