import { assertSupabaseConfigured, invokeEdgeFunction, supabase } from '@/lib/supabase';
import type { PaymentOrderRow, PaymentTransactionRow } from '@/types/database';

export interface CreatePaymentOrderResponse {
  order: PaymentOrderRow;
  liveConfigured: boolean;
  checkoutConfig: {
    provider: 'razorpay' | 'sandbox';
    keyId?: string;
    orderId: string;
    amountPaise: number;
    currency: 'INR';
    name?: string;
    description?: string;
    notice?: string;
  };
}

export interface VerifyPaymentResponse {
  verified: boolean;
  alreadyPaid?: boolean;
  mode?: 'live' | 'sandbox';
  transaction?: PaymentTransactionRow;
  error?: string;
}

export async function createPaymentOrder(
  bookingId: string,
  idempotencyKey: string
): Promise<CreatePaymentOrderResponse> {
  return invokeEdgeFunction<CreatePaymentOrderResponse>('payment-create-order', {
    bookingId,
    idempotencyKey,
  });
}

export async function verifyPaymentOrder(payload: {
  paymentOrderId: string;
  method: 'upi' | 'card' | 'netbanking' | 'wallet' | 'sandbox';
  sandboxOutcome?: 'succeed' | 'fail';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}): Promise<VerifyPaymentResponse> {
  return invokeEdgeFunction<VerifyPaymentResponse>('payment-verify', payload);
}

export async function fetchCustomerPaymentHistory(): Promise<
  (PaymentTransactionRow & { booking?: { booking_number: string; public_area_label: string } })[]
> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('payment_transactions')
    .select('*, booking:bookings(booking_number, public_area_label)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as (PaymentTransactionRow & {
    booking?: { booking_number: string; public_area_label: string };
  })[];
}

