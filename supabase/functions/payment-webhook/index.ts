import {
  corsHeaders,
  getSupabaseAdmin,
  hmacSha256Hex,
  jsonResponse,
  timingSafeEqualHex,
} from '../_shared/common.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() ?? '';
  if (!webhookSecret) {
    return jsonResponse({ error: 'Webhook secret not configured' }, 503);
  }

  // Always read RAW body string BEFORE JSON parsing for Razorpay HMAC validation
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const eventId = req.headers.get('x-razorpay-event-id') ?? '';

  if (!signature) {
    return jsonResponse({ error: 'Missing X-Razorpay-Signature header' }, 400);
  }

  const expectedDigest = await hmacSha256Hex(webhookSecret, rawBody);
  const signatureValid = timingSafeEqualHex(expectedDigest, signature);

  if (!signatureValid) {
    return jsonResponse({ error: 'Invalid webhook signature' }, 400);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const admin = getSupabaseAdmin();
  const eventType = String(payload.event ?? 'unknown');
  const idempotentEventId = eventId || `${eventType}_${await hmacSha256Hex('event', rawBody)}`;

  // Idempotency check against duplicate webhook deliveries
  const { data: existingEvent } = await admin
    .from('payment_webhook_events')
    .select('id')
    .eq('provider_event_id', idempotentEventId)
    .maybeSingle();

  if (existingEvent) {
    return jsonResponse({ status: 'duplicate_ignored', eventId: idempotentEventId });
  }

  await admin.from('payment_webhook_events').insert({
    provider: 'razorpay',
    provider_event_id: idempotentEventId,
    event_type: eventType,
    signature_valid: true,
    payload_json: payload,
  });

  const paymentEntity = (payload as {
    payload?: { payment?: { entity?: Record<string, unknown> }; refund?: { entity?: Record<string, unknown> } };
  })?.payload?.payment?.entity;

  if (paymentEntity && (eventType === 'payment.captured' || eventType === 'payment.failed')) {
    const providerOrderId = String(paymentEntity.order_id ?? '');
    const providerPaymentId = String(paymentEntity.id ?? '');
    const method = String(paymentEntity.method ?? 'upi');
    const amountPaise = Number(paymentEntity.amount ?? 0);

    const { data: order } = await admin
      .from('payment_orders')
      .select('*')
      .eq('provider_order_id', providerOrderId)
      .maybeSingle();

    if (order) {
      const { data: booking } = await admin
        .from('bookings')
        .select('*')
        .eq('id', order.booking_id)
        .single();

      if (
        eventType === 'payment.captured' &&
        booking &&
        booking.payment_status !== 'paid' &&
        amountPaise === Number(order.amount_paise) &&
        String(paymentEntity.currency ?? 'INR') === 'INR'
      ) {
        const { data: tx } = await admin
          .from('payment_transactions')
          .upsert(
            {
              payment_order_id: order.id,
              booking_id: booking.id,
              provider: 'razorpay',
              mode: 'live',
              provider_payment_id: providerPaymentId,
              method: ['upi', 'card', 'netbanking', 'wallet'].includes(method) ? method : 'upi',
              amount_paise: amountPaise > 0 ? amountPaise : order.amount_paise,
              gateway_fee_paise: Number(paymentEntity.fee ?? 0),
              status: 'captured',
              raw_event_id: idempotentEventId,
              verified_at: new Date().toISOString(),
            },
            { onConflict: 'provider_payment_id' }
          )
          .select('*')
          .single();

        await admin.from('payment_orders').update({ status: 'paid' }).eq('id', order.id);
        await admin.from('bookings').update({ payment_status: 'paid' }).eq('id', booking.id);

        if (tx) {
          await admin.from('worker_settlements').upsert(
            {
              worker_id: booking.worker_id,
              booking_id: booking.id,
              payment_transaction_id: tx.id,
              gross_paise: booking.subtotal_paise,
              commission_paise: booking.commission_paise,
              payment_charge_paise: booking.payment_fee_paise,
              tax_paise: booking.tax_paise,
              net_payable_paise: booking.worker_net_paise,
              status: 'pending',
            },
            { onConflict: 'booking_id' }
          );
        }
      } else if (eventType === 'payment.failed' && booking) {
        await admin.from('payment_orders').update({ status: 'failed' }).eq('id', order.id);
        await admin.from('bookings').update({ payment_status: 'failed' }).eq('id', booking.id);
        await admin.from('payment_transactions').upsert(
          {
            payment_order_id: order.id,
            booking_id: booking.id,
            provider: 'razorpay',
            mode: 'live',
            provider_payment_id: providerPaymentId,
            method: ['upi', 'card', 'netbanking', 'wallet'].includes(method) ? method : 'upi',
            amount_paise: amountPaise > 0 ? amountPaise : order.amount_paise,
            status: 'failed',
            failure_reason: String(paymentEntity.error_description ?? 'Payment failed'),
            raw_event_id: idempotentEventId,
          },
          { onConflict: 'provider_payment_id' }
        );
      }
    }
  }

  const refundEntity = (payload as {
    payload?: { refund?: { entity?: Record<string, unknown> } };
  })?.payload?.refund?.entity;

  if (refundEntity && eventType === 'refund.processed') {
    const providerPaymentId = String(refundEntity.payment_id ?? '');
    const providerRefundId = String(refundEntity.id ?? '');
    const refundAmount = Number(refundEntity.amount ?? 0);

    const { data: tx } = await admin
      .from('payment_transactions')
      .select('*')
      .eq('provider_payment_id', providerPaymentId)
      .maybeSingle();

    if (tx) {
      const fullRefund = refundAmount >= Number(tx.amount_paise);
      await admin
        .from('payment_transactions')
        .update({ status: fullRefund ? 'refunded' : 'partially_refunded' })
        .eq('id', tx.id);

      const { data: bookingRow } = await admin
        .from('bookings')
        .update({ payment_status: fullRefund ? 'refunded' : 'partially_refunded' })
        .eq('id', tx.booking_id)
        .select('customer_id')
        .maybeSingle();

      if (providerRefundId && refundAmount > 0 && bookingRow?.customer_id) {
        const { data: existingRefund } = await admin
          .from('refunds')
          .select('id')
          .eq('provider_refund_id', providerRefundId)
          .maybeSingle();

        const processedAt = new Date().toISOString();
        const { error: refundErr } = existingRefund
          ? await admin
              .from('refunds')
              .update({
                status: 'processed',
                amount_paise: refundAmount,
                processed_at: processedAt,
              })
              .eq('id', existingRefund.id)
          : await admin.from('refunds').insert({
              payment_transaction_id: tx.id,
              booking_id: tx.booking_id,
              requested_by: bookingRow.customer_id,
              amount_paise: refundAmount,
              reason: 'Razorpay webhook refund.processed',
              provider_refund_id: providerRefundId,
              status: 'processed',
              processed_at: processedAt,
            });

        if (refundErr) {
          console.error('refund webhook sync error:', refundErr.message);
        }
      }
    }
  }

  return jsonResponse({ status: 'processed', eventType, eventId: idempotentEventId });
});

