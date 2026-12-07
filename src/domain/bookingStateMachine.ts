import type { BookingStatus, PaymentStatus, UserRole } from '@/types/database';

export interface TransitionRule {
  next: BookingStatus;
  allowedRoles: UserRole[];
  label: string;
}

export const BOOKING_TRANSITIONS: Record<BookingStatus, TransitionRule[]> = {
  REQUESTED: [
    { next: 'QUOTE_RECEIVED', allowedRoles: ['worker', 'admin'], label: 'Submit Quotation' },
    { next: 'CONFIRMED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Confirm Booking' },
    { next: 'CANCELLED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Cancel Request' },
  ],
  QUOTE_RECEIVED: [
    { next: 'CONFIRMED', allowedRoles: ['customer', 'admin'], label: 'Accept Quotation' },
    { next: 'CANCELLED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Cancel Request' },
  ],
  CONFIRMED: [
    { next: 'WORKER_EN_ROUTE', allowedRoles: ['worker', 'admin'], label: 'Start Travelling' },
    { next: 'CANCELLED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Cancel Booking' },
  ],
  WORKER_EN_ROUTE: [
    { next: 'ARRIVED', allowedRoles: ['worker', 'admin'], label: 'Mark Arrived' },
    { next: 'CANCELLED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Cancel Booking' },
  ],
  ARRIVED: [
    { next: 'IN_PROGRESS', allowedRoles: ['worker', 'admin'], label: 'Start Work' },
    { next: 'CANCELLED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Cancel Booking' },
  ],
  IN_PROGRESS: [
    { next: 'AWAITING_CUSTOMER_CONFIRMATION', allowedRoles: ['worker', 'admin'], label: 'Mark Work Completed' },
    { next: 'DISPUTED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Raise Dispute' },
  ],
  AWAITING_CUSTOMER_CONFIRMATION: [
    { next: 'COMPLETED', allowedRoles: ['customer', 'admin'], label: 'Confirm Completion' },
    { next: 'DISPUTED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Dispute Completion' },
  ],
  COMPLETED: [
    { next: 'DISPUTED', allowedRoles: ['customer', 'worker', 'admin'], label: 'Raise Dispute' },
  ],
  CANCELLED: [],
  DISPUTED: [
    { next: 'COMPLETED', allowedRoles: ['admin'], label: 'Resolve as Completed' },
    { next: 'CANCELLED', allowedRoles: ['admin'], label: 'Resolve as Cancelled' },
  ],
};

export function canTransitionBooking(
  current: BookingStatus,
  next: BookingStatus,
  role: UserRole
): boolean {
  const rules = BOOKING_TRANSITIONS[current] ?? [];
  return rules.some((r) => r.next === next && r.allowedRoles.includes(role));
}

export function getAllowedNextTransitions(
  current: BookingStatus,
  role: UserRole
): TransitionRule[] {
  const rules = BOOKING_TRANSITIONS[current] ?? [];
  return rules.filter((r) => r.allowedRoles.includes(role));
}

export function isActiveBookingStatus(status: BookingStatus): boolean {
  return [
    'CONFIRMED',
    'WORKER_EN_ROUTE',
    'ARRIVED',
    'IN_PROGRESS',
    'AWAITING_CUSTOMER_CONFIRMATION',
  ].includes(status);
}

export function isTerminalBookingStatus(status: BookingStatus): boolean {
  return status === 'COMPLETED' || status === 'CANCELLED';
}

export function isCustomerAddressUnlocked(status: BookingStatus): boolean {
  return [
    'CONFIRMED',
    'WORKER_EN_ROUTE',
    'ARRIVED',
    'IN_PROGRESS',
    'AWAITING_CUSTOMER_CONFIRMATION',
    'COMPLETED',
    'DISPUTED',
  ].includes(status);
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'error' }
> = {
  REQUESTED: { label: 'Requested', tone: 'info' },
  QUOTE_RECEIVED: { label: 'Quote Received', tone: 'warning' },
  CONFIRMED: { label: 'Confirmed', tone: 'success' },
  WORKER_EN_ROUTE: { label: 'On the Way', tone: 'info' },
  ARRIVED: { label: 'Worker Arrived', tone: 'info' },
  IN_PROGRESS: { label: 'Work In Progress', tone: 'warning' },
  AWAITING_CUSTOMER_CONFIRMATION: { label: 'Confirm Completion', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'error' },
  DISPUTED: { label: 'Disputed', tone: 'error' },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'error' }
> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  order_created: { label: 'Checkout Started', tone: 'info' },
  pending: { label: 'Pending', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Payment Failed', tone: 'error' },
  refund_pending: { label: 'Refund Pending', tone: 'warning' },
  partially_refunded: { label: 'Partially Refunded', tone: 'info' },
  refunded: { label: 'Refunded', tone: 'info' },
};

