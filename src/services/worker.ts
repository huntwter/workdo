import { maskIdentifier } from '@/domain/validation';
import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  BookingRow,
  PricingType,
  ServiceRequestRow,
  WorkerAvailabilityRow,
  WorkerDocumentRow,
  WorkerProfileRow,
  WorkerQuoteRow,
  WorkerServiceRow,
  WorkerSettlementRow,
} from '@/types/database';

export async function applyForWorkerProfile(input: {
  displayName: string;
  bio: string;
  experienceYears: number;
  skills: string[];
  languages: string[];
  workingLocality: string;
  workingCity: string;
  workingState: string;
  workingPinCode: string;
  approxLat?: number | null;
  approxLng?: number | null;
  serviceRadiusKm: number;
  avatarUrl?: string | null;
}): Promise<WorkerProfileRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('apply_for_worker_profile', {
    p_display_name: input.displayName,
    p_bio: input.bio,
    p_experience_years: input.experienceYears,
    p_skills: input.skills,
    p_languages: input.languages,
    p_working_locality: input.workingLocality,
    p_working_city: input.workingCity,
    p_working_state: input.workingState,
    p_working_pin_code: input.workingPinCode,
    p_approx_lat: input.approxLat ?? null,
    p_approx_lng: input.approxLng ?? null,
    p_service_radius_km: input.serviceRadiusKm,
    p_avatar_url: input.avatarUrl ?? null,
  });
  if (error) throw new Error(error.message);
  return data as WorkerProfileRow;
}

export async function setWorkerOnlineStatus(isOnline: boolean): Promise<WorkerProfileRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_profiles')
    .update({
      is_online: isOnline,
      last_online_at: isOnline ? new Date().toISOString() : undefined,
    })
    .eq('user_id', user.id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as WorkerProfileRow;
}

export async function fetchMyWorkerServices(): Promise<WorkerServiceRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_services')
    .select('*')
    .eq('worker_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as WorkerServiceRow[];
}

export async function upsertWorkerService(input: {
  id?: string;
  categoryId: string;
  title: string;
  description: string;
  pricingType: PricingType;
  fixedPricePaise?: number | null;
  visitFeePaise: number;
  minEstimatePaise?: number | null;
  estimatedDurationMins?: number;
  isActive?: boolean;
}): Promise<WorkerServiceRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_services')
    .upsert({
      id: input.id,
      worker_id: user.id,
      category_id: input.categoryId,
      title: input.title.trim(),
      description: input.description.trim(),
      pricing_type: input.pricingType,
      fixed_price_paise: input.pricingType === 'fixed' ? input.fixedPricePaise ?? null : null,
      visit_fee_paise: input.visitFeePaise,
      min_estimate_paise: input.minEstimatePaise ?? null,
      estimated_duration_mins: input.estimatedDurationMins ?? 60,
      is_active: input.isActive ?? true,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as WorkerServiceRow;
}

export async function toggleWorkerServiceActive(
  serviceId: string,
  isActive: boolean
): Promise<WorkerServiceRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('worker_services')
    .update({ is_active: isActive })
    .eq('id', serviceId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as WorkerServiceRow;
}

export async function deleteWorkerService(serviceId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('worker_services').delete().eq('id', serviceId);
  if (error) throw new Error(error.message);
}

export async function fetchMyWorkerAvailability(): Promise<WorkerAvailabilityRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_availability')
    .select('*')
    .eq('worker_id', user.id)
    .order('day_of_week', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as WorkerAvailabilityRow[];
}

export async function saveWorkerAvailability(
  slots: { dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }[]
): Promise<void> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const rows = slots.map((s) => ({
    worker_id: user.id,
    day_of_week: s.dayOfWeek,
    start_time: s.startTime,
    end_time: s.endTime,
    is_available: s.isAvailable,
  }));

  const { error } = await supabase
    .from('worker_availability')
    .upsert(rows, { onConflict: 'worker_id,day_of_week' });
  if (error) throw new Error(error.message);
}

export async function fetchMyWorkerDocuments(): Promise<WorkerDocumentRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_documents')
    .select('*')
    .eq('worker_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as WorkerDocumentRow[];
}

export async function uploadWorkerDocument(input: {
  docType: WorkerDocumentRow['doc_type'];
  documentNumber?: string;
  localUri: string;
}): Promise<WorkerDocumentRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const res = await fetch(input.localUri);
  const blob = await res.blob();
  const ext = input.localUri.split('.').pop()?.toLowerCase() === 'png' ? 'png' : 'jpg';
  const storagePath = `${user.id}/${input.docType}_${Date.now()}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('worker-documents')
    .upload(storagePath, blob, {
      contentType: ext === 'png' ? 'image/png' : 'image/jpeg',
      upsert: false,
    });
  if (uploadErr) throw new Error(uploadErr.message);

  const { data, error } = await supabase
    .from('worker_documents')
    .insert({
      worker_id: user.id,
      doc_type: input.docType,
      document_number_masked: input.documentNumber ? maskIdentifier(input.documentNumber) : null,
      storage_path: storagePath,
      status: 'pending',
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as WorkerDocumentRow;
}

export async function fetchWorkerIncomingRequests(): Promise<ServiceRequestRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('service_requests')
    .select('*, category:service_categories(*)')
    .in('status', ['open', 'quoted'])
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ServiceRequestRow[];
}

export async function acceptFixedServiceRequest(requestId: string): Promise<BookingRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('accept_service_request', {
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
  return data as BookingRow;
}

export async function rejectServiceRequest(requestId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('reject_service_request', {
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
}

export async function submitWorkerQuote(input: {
  requestId: string;
  bookingId?: string | null;
  isAdditionalWork?: boolean;
  labourPaise: number;
  visitFeePaise: number;
  materialsPaise: number;
  additionalPaise: number;
  notes: string;
  proposedDate?: string | null;
  proposedSlot?: string | null;
}): Promise<WorkerQuoteRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('submit_worker_quote', {
    p_request_id: input.requestId,
    p_booking_id: input.bookingId ?? null,
    p_is_additional_work: input.isAdditionalWork ?? false,
    p_labour_paise: input.labourPaise,
    p_visit_fee_paise: input.visitFeePaise,
    p_materials_paise: input.materialsPaise,
    p_additional_paise: input.additionalPaise,
    p_notes: input.notes,
    p_proposed_date: input.proposedDate ?? null,
    p_proposed_slot: input.proposedSlot ?? null,
  });
  if (error) throw new Error(error.message);
  return data as WorkerQuoteRow;
}

export async function fetchWorkerBookings(): Promise<BookingRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('bookings')
    .select(
      '*, category:service_categories(*), customer:user_profiles!bookings_customer_id_fkey(user_id, full_name, avatar_url)'
    )
    .eq('worker_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as BookingRow[];
}

export async function fetchWorkerSettlements(): Promise<WorkerSettlementRow[]> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const { data, error } = await supabase
    .from('worker_settlements')
    .select('*, booking:bookings(booking_number, scheduled_date, public_area_label)')
    .eq('worker_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as WorkerSettlementRow[];
}
