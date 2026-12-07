import {
  corsHeaders,
  handleEdgeError,
  hmacSha256Hex,
  HttpError,
  jsonResponse,
  requireAuthenticatedUser,
  timingSafeEqualHex,
} from '../_shared/common.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user, admin } = await requireAuthenticatedUser(req);
    const body = await req.json();

    const paymentOrderId = String(body?.paymentOrderId ?? '');
    const method = String(body?.method ?? 'upi');
    const sandboxOutcome = String(body?.sandboxOutcome ?? 'succeed');
    const razorpayOrderId = String(body?.razorpayOrderId ?? '');
    const razorpayPaymentId = String(body?.razorpayPaymentId ?? '');
    const razorpaySignature = String(body?.razorpaySignature ?? '');

    if (!paymentOrderId) {
      throw new HttpError(400, 'paymentOrderId is required');
    }

    if (!['upi', 'card', 'netbanking', 'wallet', 'sandbox'].includes(method)) {
      throw new HttpError(400, 'Unsupported payment method');
    }

    const { data: order, error: orderErr } = await admin
      .from('payment_orders')
      .select('*')
      .eq('id', paymentOrderId)
      .single();

    if (orderErr || !order) {
      throw new HttpError(404, 'Payment order not found');
    }

    if (order.customer_id !== user.id) {
      throw new HttpError(403, 'Unauthorized payment verification attempt');
    }

    if (order.status === 'paid') {
      const { data: existingTx } = await admin
        .from('payment_transactions')
        .select('*')
        .eq('payment_order_id', order.id)
        .eq('status', 'captured')
        .maybeSingle();
      return jsonResponse({ verified: true, alreadyPaid: true, transaction: existingTx });
    }

    const { data: booking } = await admin
      .from('bookings')
      .select('*')
      .eq('id', order.booking_id)
      .single();

    if (!booking) throw new HttpError(404, 'Associated booking not found');

    if (booking.payment_status === 'paid') {
      throw new HttpError(409, 'Booking has already been paid');
    }

    let finalPaymentId = '';
    let txStatus: 'captured' | 'failed' = 'captured';
    let failureReason: string | null = null;

    if (order.mode === 'live') {
      const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() ?? '';
      const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() ?? '';
      if (!razorpayKeyId || !razorpayKeySecret) {
        throw new HttpError(500, 'Razorpay credentials missing on server');
      }
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        throw new HttpError(400, 'Missing Razorpay payment signature fields');
      }
      if (razorpayOrderId !== order.provider_order_id) {
        throw new HttpError(400, 'Order ID mismatch');
      }

      const expectedSig = await hmacSha256Hex(
        razorpayKeySecret,
        `${razorpayOrderId}|${razorpayPaymentId}`
      );
      if (!timingSafeEqualHex(expectedSig, razorpaySignature)) {
        throw new HttpError(400, 'Invalid Razorpay payment signature');
      }

      // Cross-verify payment state & amount directly with Razorpay Payments API
      const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
      const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`, {
        headers: { Authorization: `Basic ${basicAuth}` },
      });
      const rzpPay = await rzpRes.json();
      if (!rzpRes.ok) {
        throw new HttpError(502, 'Unable to verify payment with Razorpay API');
      }

      if (
        Number(rzpPay.amount) !== Number(order.amount_paise) ||
        rzpPay.currency !== 'INR' ||
        rzpPay.order_id !== order.provider_order_id
      ) {
        throw new HttpError(400, 'Razorpay payment details do not match order amount, currency, or order ID');
      }

      finalPaymentId = razorpayPaymentId;
      if (rzpPay.status !== 'captured' && rzpPay.status !== 'authorized') {
        txStatus = 'failed';
        failureReason = rzpPay.error_description ?? `Razorpay status: ${rzpPay.status}`;
      }
    } else {
      // Explicit sandbox test flow (never disguised as live gateway settlement)
      if (Deno.env.get('ALLOW_SANDBOX_PAYMENTS') === 'false') {
        throw new HttpError(403, 'Sandbox payments are disabled');
      }
      finalPaymentId = `pay_sandbox_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
      if (sandboxOutcome === 'fail') {
        txStatus = 'failed';
        failureReason = 'Simulated test payment failure (customer cancelled or bank declined)';
      }
    }

    const nowIso = new Date().toISOString();
    const { data: tx, error: txErr } = await admin
      .from('payment_transactions')
      .insert({
        payment_order_id: order.id,
        booking_id: booking.id,
        provider: order.provider,
        mode: order.mode,
        provider_payment_id: finalPaymentId,
        provider_signature: order.mode === 'live' ? razorpaySignature : null,
        method: order.mode === 'sandbox' ? 'sandbox' : method,
        amount_paise: order.amount_paise,
        gateway_fee_paise: 0,
        status: txStatus,
        failure_reason: failureReason,
        verified_at: txStatus === 'captured' ? nowIso : null,
      })
      .select('*')
      .single();

    if (txErr) throw new HttpError(400, txErr.message);

    if (txStatus === 'failed') {
      await admin.from('payment_orders').update({ status: 'failed' }).eq('id', order.id);
      await admin.from('bookings').update({ payment_status: 'failed' }).eq('id', booking.id);
      await admin.from('notifications').insert({
        user_id: booking.customer_id,
        type: 'payment_failed',
        title: 'Payment failed',
        body: failureReason ?? `Payment failed for booking ${booking.booking_number}. Please try again.`,
        data_json: { booking_id: booking.id, payment_order_id: order.id },
      });
      return jsonResponse({ verified: false, transaction: tx, error: failureReason }, 402);
    }

    // Recompute commission & worker net from DB pricing rule on server
    const { data: finRows } = await admin.rpc('compute_booking_financials', {
      p_subtotal_paise: booking.subtotal_paise,
      p_category_id: booking.category_id,
    });
    const fin = Array.isArray(finRows) ? finRows[0] : finRows;

    const grossPaise = Number(booking.subtotal_paise);
    const commPaise = Number(fin?.commission_paise ?? booking.commission_paise);
    const payFeePaise = Number(fin?.payment_fee_paise ?? booking.payment_fee_paise);
    const taxPaise = Number(fin?.tax_paise ?? booking.tax_paise);
    const netPaise = Math.max(0, grossPaise - commPaise - payFeePaise - taxPaise);

    await admin.from('payment_orders').update({ status: 'paid' }).eq('id', order.id);
    await admin
      .from('bookings')
      .update({
        payment_status: 'paid',
        commission_paise: commPaise,
        payment_fee_paise: payFeePaise,
        tax_paise: taxPaise,
        worker_net_paise: netPaise,
      })
      .eq('id', booking.id);

    // Record server-side settlement entry (idempotent on booking_id)
    await admin.from('worker_settlements').upsert(
      {
        worker_id: booking.worker_id,
        booking_id: booking.id,
        payment_transaction_id: tx.id,
        gross_paise: grossPaise,
        commission_paise: commPaise,
        payment_charge_paise: payFeePaise,
        tax_paise: taxPaise,
        net_payable_paise: netPaise,
        status: 'pending',
        notes:
          order.mode === 'sandbox'
            ? 'Created from sandbox test payment; manual payout reconciliation required.'
            : 'Verified gateway payment; awaiting settlement payout.',
      },
      { onConflict: 'booking_id' }
    );

    await admin.from('notifications').insert([
      {
        user_id: booking.customer_id,
        type: 'payment_success',
        title: 'Payment recorded',
        body: `Payment for booking ${booking.booking_number} completed (${order.mode} mode).`,
        data_json: { booking_id: booking.id, transaction_id: tx.id },
      },
      {
        user_id: booking.worker_id,
        type: 'settlement_update',
        title: 'Payment received for job',
        body: `Net payable ₹${(netPaise / 100).toFixed(2)} queued for settlement (${booking.booking_number}).`,
        data_json: { booking_id: booking.id },
      },
    ]);

    return jsonResponse({ verified: true, mode: order.mode, transaction: tx });
  } catch (err) {
    return handleEdgeError(err);
  }
});

