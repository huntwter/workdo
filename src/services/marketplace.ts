import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  BookingEventRow,
  BookingPrivateDetailsRow,
  BookingRow,
  BookingStatus,
  CustomerAddressRow,
  DisputeRow,
  MatchedWorkerSummary,
  ReviewRow,
  ServiceAreaRow,
  ServiceCategoryRow,
  ServiceRequestRow,
  SupportTicketRow,
  WorkerAvailabilityRow,
  WorkerProfileRow,
  WorkerQuoteRow,
  WorkerServiceRow,
} from '@/types/database';

export async function fetchServiceCategories(): Promise<ServiceCategoryRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('service_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ServiceCategoryRow[];
}

export async function fetchServiceAreas(): Promise<ServiceAreaRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('service_areas')
    .select('*')
    .eq('is_active', true)
    .order('city', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ServiceAreaRow[];
}

export async function matchNearbyWorkers(params: {
  categoryId?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  minExperience?: number;
  minRating?: number;
  onlineOnly?: boolean;
  limit?: number;
}): Promise<MatchedWorkerSummary[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('match_nearby_workers', {
    p_category_id: params.categoryId ?? null,
    p_city: params.city ?? null,
    p_lat: params.lat ?? null,
    p_lng: params.lng ?? null,
    p_min_experience: params.minExperience ?? 0,
    p_min_rating: params.minRating ?? 0,
    p_online_only: params.onlineOnly ?? false,
    p_limit: params.limit ?? 30,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as MatchedWorkerSummary[];
}

export async function fetchWorkerPublicProfile(workerId: string): Promise<{
  worker: WorkerProfileRow;
  services: (WorkerServiceRow & { category?: ServiceCategoryRow })[];
  availability: WorkerAvailabilityRow[];
  reviews: ReviewRow[];
}> {
  assertSupabaseConfigured();
  const [workerRes, svcRes, availRes, revRes] = await Promise.all([
    supabase.from('worker_profiles').select('*').eq('user_id', workerId).single(),
    supabase
      .from('worker_services')
      .select('*, category:service_categories(*)')
      .eq('worker_id', workerId)
      .eq('is_active', true),
    supabase
      .from('worker_availability')
      .select('*')
      .eq('worker_id', workerId)
      .order('day_of_week', { ascending: true }),
    supabase.rpc('get_worker_public_reviews', { p_worker_id: workerId }),
  ]);

  if (workerRes.error) throw new Error(workerRes.error.message);
  if (svcRes.error) throw new Error(svcRes.error.message);
  if (availRes.error) throw new Error(availRes.error.message);
  if (revRes.error) throw new Error(revRes.error.message);

  const mappedReviews: ReviewRow[] = (
    (revRes.data ?? []) as {
      id: string;
      booking_id: string;
      worker_id: string;
      rating: number;
      comment: string;
      created_at: string;
      customer_name: string;
      customer_avatar_url: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    booking_id: r.booking_id,
    customer_id: '',
    worker_id: r.worker_id,
    rating: r.rating,
    comment: r.comment,
    created_at: r.created_at,
    customer: {
      full_name: r.customer_name,
      avatar_url: r.customer_avatar_url,
    },
  }));

  return {
    worker: workerRes.data as WorkerProfileRow,
    services: (svcRes.data ?? []) as (WorkerServiceRow & { category?: ServiceCategoryRow })[],
    availability: (availRes.data ?? []) as WorkerAvailabilityRow[],
    reviews: mappedReviews,
  };
}

export async function fetchCustomerAddresses(): Promise<CustomerAddressRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('customer_addresses')
    .select('*')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as CustomerAddressRow[];
}

export async function upsertCustomerAddress(
  input: Omit<CustomerAddressRow, 'id' | 'customer_id' | 'created_at'> & { id?: string }
): Promise<CustomerAddressRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  if (input.is_default) {
    await supabase
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', user.id);
  }

  const payload = {
    ...input,
    customer_id: user.id,
  };

  const { data, error } = await supabase
    .from('customer_addresses')
    .upsert(payload)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CustomerAddressRow;
}

export async function deleteCustomerAddress(addressId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('customer_addresses').delete().eq('id', addressId);
  if (error) throw new Error(error.message);
}

export async function uploadBookingPhoto(localUri: string): Promise<string> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const response = await fetch(localUri);
  const blob = await response.blob();
  const ext = localUri.split('.').pop()?.toLowerCase() === 'png' ? 'png' : 'jpg';
  const filePath = `${user.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from('booking-photos').upload(filePath, blob, {
    contentType: ext === 'png' ? 'image/png' : 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return filePath;
}

export async function createServiceRequest(input: {
  idempotencyKey: string;
  categoryId: string;
  workerServiceId?: string | null;
  preferredWorkerId?: string | null;
  addressId?: string | null;
  addressSnapshot?: Record<string, unknown> | null;
  problemDescription: string;
  photoUrls: string[];
  preferredDate: string; // YYYY-MM-DD
  preferredSlot: string;
}): Promise<ServiceRequestRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('create_service_request', {
    p_idempotency_key: input.idempotencyKey,
    p_category_id: input.categoryId,
    p_worker_service_id: input.workerServiceId ?? null,
    p_preferred_worker_id: input.preferredWorkerId ?? null,
    p_address_id: input.addressId ?? null,
    p_address_snapshot: input.addressSnapshot ?? null,
    p_problem_description: input.problemDescription,
    p_photo_urls: input.photoUrls,
    p_preferred_date: input.preferredDate,
    p_preferred_slot: input.preferredSlot,
  });
  if (error) throw new Error(error.message);
  return data as ServiceRequestRow;
}

export async function fetchCustomerRequests(): Promise<
  (ServiceRequestRow & { quotes?: WorkerQuoteRow[] })[]
> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('service_requests')
    .select(
      '*, category:service_categories(*), quotes:worker_quotes(*, worker:worker_profiles(user_id, display_name, avatar_url, avg_rating, verification_status))'
    )
    .eq('customer_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as (ServiceRequestRow & { quotes?: WorkerQuoteRow[] })[];
}

export async function respondToQuote(
  quoteId: string,
  accept: boolean
): Promise<{ booking?: BookingRow; quote_status: string }> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('respond_to_quote', {
    p_quote_id: quoteId,
    p_accept: accept,
  });
  if (error) throw new Error(error.message);
  return data as { booking?: BookingRow; quote_status: string };
}

export async function cancelServiceRequest(
  requestId: string,
  reason?: string
): Promise<ServiceRequestRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('cancel_service_request', {
    p_request_id: requestId,
    p_reason: reason ?? null,
  });
  if (error) throw new Error(error.message);
  return data as ServiceRequestRow;
}

export async function getSignedBookingPhotoUrls(paths: string[]): Promise<string[]> {
  if (!paths || paths.length === 0) return [];
  assertSupabaseConfigured();
  const { data, error } = await supabase.storage
    .from('booking-photos')
    .createSignedUrls(paths, 300);
  if (error || !data) return [];
  return data.map((item) => item.signedUrl).filter((u): u is string => Boolean(u));
}

export async function fetchCustomerBookings(): Promise<BookingRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('bookings')
    .select(
      '*, category:service_categories(*), worker:worker_profiles(user_id, display_name, avatar_url, avg_rating, verification_status)'
    )
    .eq('customer_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as BookingRow[];
}

export async function fetchBookingDetails(bookingId: string): Promise<{
  booking: BookingRow;
  privateDetails: BookingPrivateDetailsRow | null;
  customerOtp: string | null;
  problemDescription: string | null;
  photoUrls: string[];
  events: BookingEventRow[];
  quotes: WorkerQuoteRow[];
  review: ReviewRow | null;
  disputes: DisputeRow[];
}> {
  assertSupabaseConfigured();

  const [bRes, privRes, secretRes, evtRes, quoteRes, revRes, dispRes] = await Promise.all([
    supabase
      .from('bookings')
      .select(
        '*, category:service_categories(*), worker:worker_profiles(user_id, display_name, avatar_url, avg_rating, verification_status), customer:user_profiles!bookings_customer_id_fkey(user_id, full_name, avatar_url)'
      )
      .eq('id', bookingId)
      .single(),
    supabase
      .from('booking_private_details')
      .select('*')
      .eq('booking_id', bookingId)
      .maybeSingle(),
    supabase
      .from('booking_customer_secrets')
      .select('completion_otp_plain')
      .eq('booking_id', bookingId)
      .maybeSingle(),
    supabase
      .from('booking_events')
      .select('*')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: true }),
    supabase
      .from('worker_quotes')
      .select('*')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: false }),
    supabase.from('reviews').select('*').eq('booking_id', bookingId).maybeSingle(),
    supabase
      .from('disputes')
      .select('*')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: false }),
  ]);

  if (bRes.error) throw new Error(bRes.error.message);
  if (evtRes.error) throw new Error(evtRes.error.message);

  const bookingRow = bRes.data as BookingRow;
  let problemDescription: string | null = null;
  let photoUrls: string[] = [];

  if (bookingRow.request_id) {
    const { data: reqData } = await supabase
      .from('service_requests')
      .select('problem_description, photo_urls')
      .eq('id', bookingRow.request_id)
      .maybeSingle();
    if (reqData) {
      problemDescription = reqData.problem_description ?? null;
      photoUrls = await getSignedBookingPhotoUrls(reqData.photo_urls ?? []);
    }
  }

  return {
    booking: bookingRow,
    privateDetails: (privRes.data as BookingPrivateDetailsRow | null) ?? null,
    customerOtp:
      (secretRes.data as { completion_otp_plain?: string } | null)?.completion_otp_plain ??
      null,
    problemDescription,
    photoUrls,
    events: (evtRes.data ?? []) as BookingEventRow[],
    quotes: (quoteRes.data ?? []) as WorkerQuoteRow[],
    review: (revRes.data as ReviewRow | null) ?? null,
    disputes: (dispRes.data ?? []) as DisputeRow[],
  };
}

export async function transitionBookingStatus(
  bookingId: string,
  newStatus: BookingStatus,
  options?: {
    note?: string;
    otp?: string;
    rescheduleDate?: string;
    rescheduleSlot?: string;
  }
): Promise<BookingRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('transition_booking_status', {
    p_booking_id: bookingId,
    p_new_status: newStatus,
    p_note: options?.note ?? null,
    p_otp: options?.otp ?? null,
    p_reschedule_date: options?.rescheduleDate ?? null,
    p_reschedule_slot: options?.rescheduleSlot ?? null,
  });
  if (error) throw new Error(error.message);
  return data as BookingRow;
}

export async function submitBookingReview(
  bookingId: string,
  rating: number,
  comment: string
): Promise<ReviewRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('submit_booking_review', {
    p_booking_id: bookingId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw new Error(error.message);
  return data as ReviewRow;
}

export async function raiseBookingDispute(
  bookingId: string,
  reasonCode: string,
  description: string
): Promise<DisputeRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('raise_booking_dispute', {
    p_booking_id: bookingId,
    p_reason_code: reasonCode,
    p_description: description,
    p_evidence_urls: [],
  });
  if (error) throw new Error(error.message);
  return data as DisputeRow;
}

export async function fetchSupportTickets(): Promise<SupportTicketRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as SupportTicketRow[];
}

export async function createSupportTicket(input: {
  category: SupportTicketRow['category'];
  subject: string;
  description: string;
  bookingId?: string | null;
}): Promise<SupportTicketRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('support_tickets')
    .insert({
      user_id: user.id,
      booking_id: input.bookingId ?? null,
      category: input.category,
      subject: input.subject.trim(),
      description: input.description.trim(),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as SupportTicketRow;
}
