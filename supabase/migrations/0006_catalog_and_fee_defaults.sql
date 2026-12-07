-- Workdo PostgreSQL Schema Migration 0006
-- Production-safe catalog defaults: Service Categories, Indian Cities, Default 8% Commission Config

INSERT INTO public.service_categories (slug, name, icon_name, description, default_pricing_type, base_visit_fee_paise, starting_price_paise, is_popular, sort_order)
VALUES
  ('plumber', 'Plumber', 'water-outline', 'Tap leaks, pipe fitting, drainage, water tank & bathroom repairs', 'quotation', 14900, 29900, true, 10),
  ('electrician', 'Electrician', 'flash-outline', 'Switchboards, MCB tripping, fan & light installation, inverter wiring', 'fixed', 14900, 24900, true, 20),
  ('ac-technician', 'AC Technician', 'snow-outline', 'AC servicing, gas refilling, split/window installation & cooling fixes', 'fixed', 19900, 49900, true, 30),
  ('cleaning', 'Cleaning Pro', 'sparkles-outline', 'Deep home cleaning, kitchen degreasing, bathroom & sofa sanitization', 'fixed', 0, 79900, true, 40),
  ('carpenter', 'Carpenter', 'hammer-outline', 'Door hinges, modular furniture assembly, locks & custom woodwork', 'quotation', 19900, 34900, true, 50),
  ('painter', 'Painter', 'color-palette-outline', 'Interior/exterior wall painting, waterproofing & texture touch-ups', 'quotation', 19900, 99900, false, 60),
  ('appliance-repair', 'Appliance Repair', 'hardware-chip-outline', 'Washing machine, refrigerator, microwave & RO purifier repair', 'quotation', 19900, 34900, true, 70),
  ('mechanic', 'Mechanic', 'car-outline', 'Two-wheeler & car doorstep servicing, battery jumpstart & brake check', 'quotation', 19900, 39900, false, 80),
  ('pest-control', 'Pest Control', 'bug-outline', 'Cockroach, termite, mosquito & bed-bug treatment with safe sprays', 'fixed', 0, 69900, false, 90),
  ('handyman', 'Local Handyman', 'construct-outline', 'TV mounting, curtain rods, drilling & odd household fixes', 'fixed', 14900, 24900, false, 100)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.service_areas (city, state, area_name, pin_code_prefix, center_lat, center_lng, radius_km, is_active)
VALUES
  ('Bengaluru', 'Karnataka', 'Central & East Bengaluru', '560', 12.9716, 77.5946, 30, true),
  ('Mumbai', 'Maharashtra', 'Mumbai Metropolitan', '400', 19.0760, 72.8777, 35, true),
  ('Delhi', 'Delhi', 'Delhi NCR', '110', 28.6139, 77.2090, 35, true),
  ('Pune', 'Maharashtra', 'Pune City', '411', 18.5204, 73.8567, 25, true),
  ('Hyderabad', 'Telangana', 'Hyderabad Metro', '500', 17.3850, 78.4867, 30, true),
  ('Chennai', 'Tamil Nadu', 'Chennai City', '600', 13.0827, 80.2707, 25, true)
ON CONFLICT (city, area_name) DO NOTHING;

-- Default global Workdo platform commission: 8.00% (800 bps)
INSERT INTO public.platform_fee_configs (category_id, commission_bps, payment_fee_bps, tax_bps, min_commission_paise, is_active)
SELECT NULL, 800, 0, 0, 0, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.platform_fee_configs WHERE category_id IS NULL AND is_active = true
);

