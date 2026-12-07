-- Workdo PostgreSQL Schema Migration 0007
-- Customer open request cancellation RPC + additional Realtime publications

CREATE OR REPLACE FUNCTION public.cancel_service_request(
  p_request_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.service_requests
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

  SELECT * INTO v_req
  FROM public.service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service request not found';
  END IF;

  IF v_req.customer_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized to cancel this service request';
  END IF;

  IF v_req.status NOT IN ('open', 'quoted') THEN
    RAISE EXCEPTION 'Only open or quoted requests can be cancelled (current: %)', v_req.status;
  END IF;

  UPDATE public.service_requests
  SET status = 'cancelled'
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  UPDATE public.worker_quotes
  SET status = 'expired', responded_at = now()
  WHERE request_id = v_req.id AND status = 'pending';

  RETURN v_req;
END;
$$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.booking_events;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.worker_profiles;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

