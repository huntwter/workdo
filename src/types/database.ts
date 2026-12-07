export type UserRole = 'customer' | 'worker' | 'admin';

export type VerificationStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type PricingType = 'fixed' | 'quotation';

export type ServiceRequestStatus =
  | 'open'
  | 'quoted'
  | 'accepted'
  | 'expired'
  | 'cancelled'
  | 'declined';

export type QuoteStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'superseded'
  | 'additional_pending'
  | 'additional_approved'
  | 'additional_declined';

export type BookingStatus =
  | 'REQUESTED'
  | 'QUOTE_RECEIVED'
  | 'CONFIRMED'
  | 'WORKER_EN_ROUTE'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'AWAITING_CUSTOMER_CONFIRMATION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'DISPUTED';

export type PaymentStatus =
  | 'unpaid'
  | 'order_created'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refund_pending'
  | 'partially_refunded'
  | 'refunded';

export type PaymentMode = 'sandbox' | 'live';
export type SettlementStatus = 'pending' | 'processing' | 'settled' | 'on_hold' | 'reversed';
export type DisputeStatus =
  | 'open'
  | 'under_review'
  | 'resolved_customer'
  | 'resolved_worker'
  | 'resolved_split'
  | 'closed';

export interface UserRow {
  id: string;
  phone: string | null;
  account_status: 'active' | 'suspended' | 'deletion_requested' | 'deleted';
  deletion_requested_at: string | null;
  deletion_reason: string | null;
  created_at: string;
}

export interface UserProfileRow {
  user_id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  preferred_language: 'en' | 'hi';
  active_role_mode: 'customer' | 'worker';
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface UserRoleRow {
  id: string;
  user_id: string;
  role: UserRole;
  created_at: string;
}

export interface ServiceAreaRow {
  id: string;
  city: string;
  state: string;
  area_name: string;
  pin_code_prefix: string;
  center_lat: number;
  center_lng: number;
  radius_km: number;
  is_active: boolean;
}

export interface CustomerAddressRow {
  id: string;
  customer_id: string;
  label: string;
  recipient_name: string | null;
  contact_phone: string | null;
  address_line1: string;
  address_line2: string | null;
  landmark: string | null;
  locality: string;
  city: string;
  state: string;
  pin_code: string;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
  created_at: string;
}

export interface WorkerProfileRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  experience_years: number;
  skills: string[];
  languages: string[];
  service_area_id: string | null;
  working_locality: string;
  working_city: string;
  working_state: string;
  working_pin_code: string | null;
  approx_lat: number | null;
  approx_lng: number | null;
  service_radius_km: number;
  is_online: boolean;
  last_online_at: string | null;
  verification_status: VerificationStatus;
  verification_notes: string | null;
  verified_at: string | null;
  avg_rating: number;
  total_reviews: number;
  total_completed_jobs: number;
  profile_completion_pct: number;
  created_at: string;
}

export interface WorkerDocumentRow {
  id: string;
  worker_id: string;
  doc_type: 'government_id' | 'trade_certificate' | 'police_verification' | 'selfie_kyc' | 'other';
  document_number_masked: string | null;
  storage_path: string;
  status: VerificationStatus;
  reviewer_notes: string | null;
  created_at: string;
}

export interface ServiceCategoryRow {
  id: string;
  slug: string;
  name: string;
  icon_name: string;
  description: string;
  default_pricing_type: PricingType;
  base_visit_fee_paise: number;
  starting_price_paise: number;
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface WorkerServiceRow {
  id: string;
  worker_id: string;
  category_id: string;
  title: string;
  description: string;
  pricing_type: PricingType;
  fixed_price_paise: number | null;
  visit_fee_paise: number;
  min_estimate_paise: number | null;
  estimated_duration_mins: number | null;
  is_active: boolean;
}

export interface WorkerAvailabilityRow {
  id: string;
  worker_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_available: boolean;
}

export interface MatchedWorkerSummary {
  worker_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  experience_years: number;
  skills: string[];
  languages: string[];
  working_locality: string;
  working_city: string;
  service_radius_km: number;
  is_online: boolean;
  verification_status: VerificationStatus;
  avg_rating: number;
  total_reviews: number;
  total_completed_jobs: number;
  distance_km: number | null;
  starting_price_paise: number | null;
  pricing_type: PricingType | null;
}

export interface ServiceRequestRow {
  id: string;
  idempotency_key: string;
  customer_id: string;
  category_id: string;
  worker_service_id: string | null;
  preferred_worker_id: string | null;
  address_id: string | null;
  public_area_label: string;
  city: string;
  state: string;
  pin_code: string;
  problem_description: string;
  photo_urls: string[];
  preferred_date: string;
  preferred_slot: string;
  pricing_type: PricingType;
  quoted_fixed_paise: number | null;
  status: ServiceRequestStatus;
  matched_worker_ids: string[];
  rejected_worker_ids: string[];
  expires_at: string;
  created_at: string;
  category?: ServiceCategoryRow;
}

export interface WorkerQuoteRow {
  id: string;
  request_id: string;
  booking_id: string | null;
  worker_id: string;
  is_additional_work: boolean;
  labour_paise: number;
  visit_fee_paise: number;
  materials_paise: number;
  additional_paise: number;
  total_paise: number;
  notes: string;
  proposed_date: string | null;
  proposed_slot: string | null;
  status: QuoteStatus;
  expires_at: string;
  created_at: string;
  worker?: Pick<WorkerProfileRow, 'user_id' | 'display_name' | 'avatar_url' | 'avg_rating' | 'verification_status'>;
}

export interface BookingRow {
  id: string;
  booking_number: string;
  request_id: string;
  active_quote_id: string | null;
  customer_id: string;
  worker_id: string;
  category_id: string;
  worker_service_id: string | null;
  status: BookingStatus;
  payment_status: PaymentStatus;
  pricing_type: PricingType;
  public_area_label: string;
  city: string;
  pin_code: string;
  scheduled_date: string;
  scheduled_slot: string;
  labour_paise: number;
  visit_fee_paise: number;
  materials_paise: number;
  additional_paise: number;
  subtotal_paise: number;
  commission_rate_bps: number;
  commission_paise: number;
  payment_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  worker_net_paise: number;
  completion_otp_last4: string | null;
  completion_confirmed_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  category?: ServiceCategoryRow;
  worker?: Pick<WorkerProfileRow, 'user_id' | 'display_name' | 'avatar_url' | 'avg_rating' | 'verification_status'>;
  customer?: Pick<UserProfileRow, 'user_id' | 'full_name' | 'avatar_url'>;
}

export interface BookingPrivateDetailsRow {
  booking_id: string;
  full_address_json: {
    label?: string;
    address_line1?: string;
    address_line2?: string | null;
    landmark?: string | null;
    locality?: string;
    city?: string;
    state?: string;
    pin_code?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  customer_phone_masked: string | null;
  completion_otp_plain: string | null;
}

export interface BookingEventRow {
  id: string;
  booking_id: string;
  previous_status: BookingStatus | null;
  new_status: BookingStatus;
  actor_id: string | null;
  actor_role: UserRole | null;
  note: string | null;
  created_at: string;
}

export interface BookingMessageRow {
  id: string;
  booking_id: string;
  sender_id: string | null;
  message_type: 'text' | 'system' | 'image';
  body: string;
  attachment_url: string | null;
  read_at: string | null;
  created_at: string;
}

export interface PlatformFeeConfigRow {
  id: string;
  category_id: string | null;
  commission_bps: number;
  payment_fee_bps: number;
  tax_bps: number;
  min_commission_paise: number;
  is_active: boolean;
  updated_at: string;
}

export interface PaymentOrderRow {
  id: string;
  idempotency_key: string;
  booking_id: string;
  customer_id: string;
  provider: 'razorpay' | 'sandbox';
  mode: PaymentMode;
  provider_order_id: string | null;
  amount_paise: number;
  currency: 'INR';
  receipt: string;
  status: 'created' | 'attempted' | 'paid' | 'failed' | 'expired';
  created_at: string;
}

export interface PaymentTransactionRow {
  id: string;
  payment_order_id: string;
  booking_id: string;
  provider: string;
  mode: PaymentMode;
  provider_payment_id: string | null;
  method: string;
  amount_paise: number;
  gateway_fee_paise: number;
  status: 'authorized' | 'captured' | 'failed' | 'refunded' | 'partially_refunded';
  failure_reason: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface WorkerSettlementRow {
  id: string;
  worker_id: string;
  booking_id: string;
  payment_transaction_id: string | null;
  gross_paise: number;
  commission_paise: number;
  payment_charge_paise: number;
  tax_paise: number;
  net_payable_paise: number;
  status: SettlementStatus;
  payout_mode: string;
  payout_reference: string | null;
  notes: string | null;
  settled_at: string | null;
  created_at: string;
  booking?: Pick<BookingRow, 'booking_number' | 'scheduled_date' | 'public_area_label'>;
}

export interface ReviewRow {
  id: string;
  booking_id: string;
  customer_id: string;
  worker_id: string;
  rating: number;
  comment: string;
  created_at: string;
  customer?: Pick<UserProfileRow, 'full_name' | 'avatar_url'>;
}

export interface DisputeRow {
  id: string;
  booking_id: string;
  raised_by: string;
  reason_code: string;
  description: string;
  status: DisputeStatus;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  booking?: Pick<BookingRow, 'booking_number' | 'total_paise' | 'status' | 'payment_status'>;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data_json: Record<string, unknown>;
  channel: 'push' | 'in_app';
  delivery_status: 'queued' | 'sent' | 'delivered' | 'failed';
  read_at: string | null;
  created_at: string;
}

export interface SupportTicketRow {
  id: string;
  user_id: string;
  booking_id: string | null;
  category: 'booking' | 'payment' | 'account' | 'safety' | 'other';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  admin_notes: string | null;
  created_at: string;
}

export interface AdminAuditLogRow {
  id: string;
  admin_id: string;
  action: string;
  target_table: string;
  target_id: string;
  reason: string | null;
  created_at: string;
}

