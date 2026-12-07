import { assertSupabaseConfigured, invokeEdgeFunction, supabase } from '@/lib/supabase';
import type {
  AdminAuditLogRow,
  BookingRow,
  DisputeRow,
  PaymentTransactionRow,
  PlatformFeeConfigRow,
  ServiceAreaRow,
  ServiceCategoryRow,
  UserProfileRow,
  UserRow,
  VerificationStatus,
  WorkerDocumentRow,
  WorkerProfileRow,
  WorkerSettlementRow,
} from '@/types/database';

export interface AdminOverviewMetrics {
  totalUsers: number;
  totalWorkers: number;
  pendingVerifications: number;
  activeBookings: number;
  completedBookings: number;
  openDisputes: number;
  grossPaidPaise: number;
  totalCommissionPaise: number;
  pendingSettlementsPaise: number;
}

export async function fetchAdminOverviewMetrics(): Promise<AdminOverviewMetrics> {
  assertSupabaseConfigured();
  const [usersRes, workersRes, pendingRes, bookingsRes, disputesRes, settlementsRes] =
    await Promise.all([
      supabase.from('users').select('id', { count: 'exact', head: true }),
      supabase.from('worker_profiles').select('user_id', { count: 'exact', head: true }),
      supabase
        .from('worker_profiles')
        .select('user_id', { count: 'exact', head: true })
        .in('verification_status', ['pending', 'under_review']),
      supabase.from('bookings').select('status, payment_status, subtotal_paise, commission_paise'),
      supabase
        .from('disputes')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'under_review']),
      supabase.from('worker_settlements').select('status, net_payable_paise'),
    ]);

  const bookings = bookingsRes.data ?? [];
  const activeBookings = bookings.filter((b) =>
    ['CONFIRMED', 'WORKER_EN_ROUTE', 'ARRIVED', 'IN_PROGRESS', 'AWAITING_CUSTOMER_CONFIRMATION'].includes(
      b.status
    )
  ).length;
  const completedBookings = bookings.filter((b) => b.status === 'COMPLETED').length;
  const paidBookings = bookings.filter((b) => b.payment_status === 'paid');
  const grossPaidPaise = paidBookings.reduce((acc, b) => acc + Number(b.subtotal_paise ?? 0), 0);
  const totalCommissionPaise = paidBookings.reduce(
    (acc, b) => acc + Number(b.commission_paise ?? 0),
    0
  );

  const settlements = settlementsRes.data ?? [];
  const pendingSettlementsPaise = settlements
    .filter((s) => s.status === 'pending' || s.status === 'processing')
    .reduce((acc, s) => acc + Number(s.net_payable_paise ?? 0), 0);

  return {
    totalUsers: usersRes.count ?? 0,
    totalWorkers: workersRes.count ?? 0,
    pendingVerifications: pendingRes.count ?? 0,
    activeBookings,
    completedBookings,
    openDisputes: disputesRes.count ?? 0,
    grossPaidPaise,
    totalCommissionPaise,
    pendingSettlementsPaise,
  };
}

export async function fetchAdminUsers(): Promise<(UserRow & { profile?: UserProfileRow })[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('users')
    .select('*, profile:user_profiles(*)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as (UserRow & { profile?: UserProfileRow })[];
}

export async function fetchAdminWorkers(): Promise<
  (WorkerProfileRow & { documents?: WorkerDocumentRow[] })[]
> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('worker_profiles')
    .select('*, documents:worker_documents(*)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as (WorkerProfileRow & { documents?: WorkerDocumentRow[] })[];
}

export async function fetchAdminBookings(): Promise<BookingRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('bookings')
    .select(
      '*, category:service_categories(*), worker:worker_profiles(user_id, display_name, avatar_url, avg_rating, verification_status), customer:user_profiles!bookings_customer_id_fkey(user_id, full_name, avatar_url)'
    )
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as BookingRow[];
}

export async function fetchAdminFinanceData(): Promise<{
  transactions: PaymentTransactionRow[];
  settlements: WorkerSettlementRow[];
  disputes: DisputeRow[];
  feeConfigs: PlatformFeeConfigRow[];
}> {
  assertSupabaseConfigured();
  const [txRes, setRes, dispRes, feeRes] = await Promise.all([
    supabase.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(80),
    supabase
      .from('worker_settlements')
      .select('*, booking:bookings(booking_number, scheduled_date, public_area_label)')
      .order('created_at', { ascending: false })
      .limit(80),
    supabase
      .from('disputes')
      .select('*, booking:bookings(booking_number, total_paise, status, payment_status)')
      .order('created_at', { ascending: false })
      .limit(80),
    supabase.from('platform_fee_configs').select('*').order('created_at', { ascending: false }),
  ]);

  if (txRes.error) throw new Error(txRes.error.message);
  if (setRes.error) throw new Error(setRes.error.message);
  if (dispRes.error) throw new Error(dispRes.error.message);
  if (feeRes.error) throw new Error(feeRes.error.message);

  return {
    transactions: (txRes.data ?? []) as PaymentTransactionRow[],
    settlements: (setRes.data ?? []) as WorkerSettlementRow[],
    disputes: (dispRes.data ?? []) as DisputeRow[],
    feeConfigs: (feeRes.data ?? []) as PlatformFeeConfigRow[],
  };
}

export async function fetchAdminAuditLogs(): Promise<AdminAuditLogRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminAuditLogRow[];
}

export async function adminReviewWorker(
  workerId: string,
  status: Exclude<VerificationStatus, 'pending'>,
  notes: string
): Promise<WorkerProfileRow> {
  const res = await invokeEdgeFunction<{ worker: WorkerProfileRow }>('admin-actions', {
    action: 'review_worker',
    workerId,
    status,
    notes,
  });
  return res.worker;
}

export async function adminGetWorkerDocumentSignedUrl(storagePath: string): Promise<string> {
  const res = await invokeEdgeFunction<{ signedUrl: string }>('admin-actions', {
    action: 'get_worker_document_url',
    storagePath,
  });
  return res.signedUrl;
}

export async function adminManageUserStatus(
  userId: string,
  status: 'active' | 'suspended',
  reason: string
): Promise<void> {
  await invokeEdgeFunction('admin-actions', {
    action: 'manage_user_status',
    userId,
    status,
    reason,
  });
}

export async function adminSettleWorkerPayout(
  settlementId: string,
  payoutReference: string,
  notes?: string
): Promise<WorkerSettlementRow> {
  const res = await invokeEdgeFunction<{ settlement: WorkerSettlementRow }>('admin-actions', {
    action: 'settle_worker_payout',
    settlementId,
    payoutReference,
    notes,
  });
  return res.settlement;
}

export async function adminResolveDispute(payload: {
  disputeId: string;
  status: 'resolved_customer' | 'resolved_worker' | 'resolved_split' | 'closed';
  resolutionNotes: string;
  bookingStatus: 'COMPLETED' | 'CANCELLED';
  refundPaise?: number;
}): Promise<DisputeRow> {
  const res = await invokeEdgeFunction<{ dispute: DisputeRow }>('admin-actions', {
    action: 'resolve_dispute',
    ...payload,
  });
  return res.dispute;
}

export async function adminUpdateFeeConfig(payload: {
  categoryId?: string | null;
  commissionBps: number;
  paymentFeeBps?: number;
  taxBps?: number;
  minCommissionPaise?: number;
}): Promise<PlatformFeeConfigRow> {
  const res = await invokeEdgeFunction<{ feeConfig: PlatformFeeConfigRow }>('admin-actions', {
    action: 'update_fee_config',
    ...payload,
  });
  return res.feeConfig;
}

export async function adminUpsertCategory(payload: {
  id?: string;
  slug: string;
  name: string;
  iconName: string;
  description: string;
  defaultPricingType: 'fixed' | 'quotation';
  baseVisitFeePaise: number;
  startingPricePaise: number;
  isPopular: boolean;
  isActive: boolean;
}): Promise<ServiceCategoryRow> {
  const res = await invokeEdgeFunction<{ category: ServiceCategoryRow }>('admin-actions', {
    action: 'upsert_category',
    ...payload,
  });
  return res.category;
}

export async function adminUpsertServiceArea(payload: {
  id?: string;
  city: string;
  state: string;
  areaName: string;
  pinCodePrefix: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  isActive: boolean;
}): Promise<ServiceAreaRow> {
  const res = await invokeEdgeFunction<{ serviceArea: ServiceAreaRow }>('admin-actions', {
    action: 'upsert_service_area',
    ...payload,
  });
  return res.serviceArea;
}

export interface ReconciliationReport {
  checkedAt: string;
  paidBookingsCount: number;
  capturedTransactionsCount: number;
  settlementsCount: number;
  missingTransactionBookings: string[];
  missingSettlementBookings: string[];
  healthy: boolean;
}

export async function adminReconcilePayments(): Promise<ReconciliationReport> {
  const res = await invokeEdgeFunction<{ report: ReconciliationReport }>('admin-actions', {
    action: 'reconcile_payments',
  });
  return res.report;
}
