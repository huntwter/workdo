-- Workdo PostgreSQL Schema Migration 0004
-- Comprehensive Row Level Security (RLS) Policies

-- Enable RLS on every table in public schema
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_request_private_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_fee_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. users
CREATE POLICY users_select_own_or_admin ON public.users
  FOR SELECT USING (id = auth.uid() OR public.is_admin());

CREATE POLICY users_update_own_safe ON public.users
  FOR UPDATE USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (id = auth.uid() AND account_status IN ('active', 'deletion_requested'))
  );

-- 2. user_profiles
CREATE POLICY user_profiles_select_authenticated ON public.user_profiles
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY user_profiles_update_own ON public.user_profiles
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (
    user_id = auth.uid() OR public.is_admin()
  );

-- 3. user_roles (never self-insertable or self-escalatable to admin!)
CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

-- Only admins via backend or service_role may manage user_roles directly
CREATE POLICY user_roles_admin_manage ON public.user_roles
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. service_areas (publicly readable when active; admin-managed)
CREATE POLICY service_areas_select_public ON public.service_areas
  FOR SELECT USING (is_active = true OR public.is_admin());

CREATE POLICY service_areas_admin_manage ON public.service_areas
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 5. customer_addresses (strictly owner + admin)
CREATE POLICY customer_addresses_owner_all ON public.customer_addresses
  FOR ALL USING (customer_id = auth.uid() OR public.is_admin())
  WITH CHECK (customer_id = auth.uid() OR public.is_admin());

-- 6. worker_profiles
-- Approved workers are discoverable by authenticated users; workers can read their own regardless of status
CREATE POLICY worker_profiles_select ON public.worker_profiles
  FOR SELECT USING (
    verification_status = 'approved'
    OR user_id = auth.uid()
    OR public.is_admin()
  );

CREATE POLICY worker_profiles_update_own ON public.worker_profiles
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- 7. worker_documents (strictly owning worker + admin; never readable by other customers/workers)
CREATE POLICY worker_documents_select_own_or_admin ON public.worker_documents
  FOR SELECT USING (worker_id = auth.uid() OR public.is_admin());

CREATE POLICY worker_documents_insert_own ON public.worker_documents
  FOR INSERT WITH CHECK (worker_id = auth.uid());

CREATE POLICY worker_documents_admin_update ON public.worker_documents
  FOR UPDATE USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY worker_documents_delete_own_pending ON public.worker_documents
  FOR DELETE USING ((worker_id = auth.uid() AND status = 'pending') OR public.is_admin());

-- 8. service_categories
CREATE POLICY service_categories_select ON public.service_categories
  FOR SELECT USING (is_active = true OR public.is_admin());

CREATE POLICY service_categories_admin_manage ON public.service_categories
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 9. worker_services
CREATE POLICY worker_services_select ON public.worker_services
  FOR SELECT USING (
    is_active = true
    OR worker_id = auth.uid()
    OR public.is_admin()
  );

CREATE POLICY worker_services_manage_own ON public.worker_services
  FOR ALL USING (worker_id = auth.uid() OR public.is_admin())
  WITH CHECK (worker_id = auth.uid() OR public.is_admin());

-- 10. worker_availability
CREATE POLICY worker_availability_select ON public.worker_availability
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY worker_availability_manage_own ON public.worker_availability
  FOR ALL USING (worker_id = auth.uid() OR public.is_admin())
  WITH CHECK (worker_id = auth.uid() OR public.is_admin());

-- 11. service_requests (customers see own; matched/preferred approved workers see open/quoted requests; admins see all)
CREATE POLICY service_requests_select ON public.service_requests
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.is_admin()
    OR (
      status IN ('open', 'quoted')
      AND (preferred_worker_id = auth.uid() OR auth.uid() = ANY(matched_worker_ids))
      AND NOT (auth.uid() = ANY(rejected_worker_ids))
      AND EXISTS (
        SELECT 1 FROM public.worker_profiles wp
        WHERE wp.user_id = auth.uid() AND wp.verification_status = 'approved'
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.request_id = service_requests.id AND b.worker_id = auth.uid()
    )
  );

-- 12. service_request_private_addresses (NEVER visible to workers before confirmation!)
CREATE POLICY service_request_private_addresses_select ON public.service_request_private_addresses
  FOR SELECT USING (customer_id = auth.uid() OR public.is_admin());

-- 13. bookings (only customer, assigned worker, and admins)
CREATE POLICY bookings_select_participant_or_admin ON public.bookings
  FOR SELECT USING (
    customer_id = auth.uid()
    OR worker_id = auth.uid()
    OR public.is_admin()
  );

-- 14. booking_private_details (customer + admin always; assigned worker ONLY after booking CONFIRMED!)
CREATE POLICY booking_private_details_select ON public.booking_private_details
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.is_admin()
    OR public.is_booking_confirmed_for_worker(booking_id)
  );

-- 15. worker_quotes
CREATE POLICY worker_quotes_select ON public.worker_quotes
  FOR SELECT USING (
    worker_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.service_requests sr
      WHERE sr.id = worker_quotes.request_id AND sr.customer_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = worker_quotes.booking_id AND b.customer_id = auth.uid()
    )
  );

-- 16. booking_events
CREATE POLICY booking_events_select ON public.booking_events
  FOR SELECT USING (
    public.is_booking_participant(booking_id) OR public.is_admin()
  );

-- 17. booking_messages (participant-only read & write)
CREATE POLICY booking_messages_select ON public.booking_messages
  FOR SELECT USING (
    public.is_booking_participant(booking_id) OR public.is_admin()
  );

CREATE POLICY booking_messages_insert ON public.booking_messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid()
    AND message_type IN ('text', 'image')
    AND public.is_booking_participant(booking_id)
  );

CREATE POLICY booking_messages_update_read ON public.booking_messages
  FOR UPDATE USING (public.is_booking_participant(booking_id))
  WITH CHECK (public.is_booking_participant(booking_id));

-- 18. platform_fee_configs
CREATE POLICY platform_fee_configs_select ON public.platform_fee_configs
  FOR SELECT USING (is_active = true OR public.is_admin());

CREATE POLICY platform_fee_configs_admin_manage ON public.platform_fee_configs
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 19. payment_orders (customer + booking worker read-only; backend creates/updates)
CREATE POLICY payment_orders_select ON public.payment_orders
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = payment_orders.booking_id AND b.worker_id = auth.uid()
    )
  );

-- 20. payment_transactions (read-only for booking participants & admin; NEVER writable by client!)
CREATE POLICY payment_transactions_select ON public.payment_transactions
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = payment_transactions.booking_id
        AND (b.customer_id = auth.uid() OR b.worker_id = auth.uid())
    )
  );

-- 21. payment_webhook_events (admin read-only)
CREATE POLICY payment_webhook_events_admin_select ON public.payment_webhook_events
  FOR SELECT USING (public.is_admin());

-- 22. worker_settlements (strictly read-only for worker + admin; backend creates/settles)
CREATE POLICY worker_settlements_select ON public.worker_settlements
  FOR SELECT USING (worker_id = auth.uid() OR public.is_admin());

-- 23. refunds (booking participants + admin read-only)
CREATE POLICY refunds_select ON public.refunds
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = refunds.booking_id
        AND (b.customer_id = auth.uid() OR b.worker_id = auth.uid())
    )
  );

-- 24. reviews (publicly readable for approved worker profiles; inserted only via RPC)
CREATE POLICY reviews_select_public ON public.reviews
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 25. disputes (participants + admin)
CREATE POLICY disputes_select ON public.disputes
  FOR SELECT USING (
    public.is_booking_participant(booking_id) OR public.is_admin()
  );

-- 26. notifications (owner + admin)
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY notifications_update_own_read ON public.notifications
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 27. user_push_tokens
CREATE POLICY user_push_tokens_own ON public.user_push_tokens
  FOR ALL USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- 28. support_tickets
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY support_tickets_insert_own ON public.support_tickets
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY support_tickets_admin_update ON public.support_tickets
  FOR UPDATE USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 29. admin_audit_logs (append-only, strictly admin read)
CREATE POLICY admin_audit_logs_admin_select ON public.admin_audit_logs
  FOR SELECT USING (public.is_admin());

