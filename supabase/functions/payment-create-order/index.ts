import {
  corsHeaders,
  handleEdgeError,
  HttpError,
  jsonResponse,
  requireAuthenticatedUser,
} from '../_shared/common.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user, admin } = await requireAuthenticatedUser(req);
    const body = await req.json();
    const bookingId = String(body?.bookingId ?? '');
    const idempotencyKey = String(body?.idempotencyKey ?? '').trim();

    if (!bookingId || !idempotencyKey) {
      throw new HttpError(400, 'bookingId and idempotencyKey are required');
    }

    // Scoped idempotency: belong strictly to this customer and booking
    const { data: existingOrder } = await admin
      .from('payment_orders')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingOrder) {
      if (existingOrder.customer_id !== user.id || existingOrder.booking_id !== bookingId) {
        throw new HttpError(409, 'Idempotency key belongs to a different payment request');
      }
      if (existingOrder.status === 'paid') {
        throw new HttpError(409, 'Payment order has already been paid');
      }
      const { data: bookingRow } = await admin
        .from('bookings')
        .select('payment_status, booking_number')
        .eq('id', bookingId)
        .maybeSingle();
      if (bookingRow?.payment_status === 'paid') {
        throw new HttpError(409, 'Booking is already paid');
      }

      const existingIsLive = existingOrder.mode === 'live';
      const meta = (existingOrder.metadata_json ?? {}) as Record<string, unknown>;
      const keyId =
        (typeof meta.keyId === 'string' && meta.keyId) ||
        Deno.env.get('RAZORPAY_KEY_ID')?.trim() ||
        undefined;

      return jsonResponse({
        order: existingOrder,
        liveConfigured: existingIsLive,
        checkoutConfig: existingIsLive
          ? {
              provider: 'razorpay',
              keyId,
              orderId: existingOrder.provider_order_id,
              amountPaise: existingOrder.amount_paise,
              currency: existingOrder.currency ?? 'INR',
              name: 'Workdo',
              description: `Payment for booking ${existingOrder.receipt ?? bookingRow?.booking_number ?? bookingId}`,
            }
          : {
              provider: 'sandbox',
              orderId: existingOrder.provider_order_id,
              amountPaise: existingOrder.amount_paise,
              currency: existingOrder.currency ?? 'INR',
              notice: 'Live Razorpay merchant keys are unconfigured. Sandbox test verification active.',
            },
      });
    }

    // Server-side lookup: NEVER trust frontend-supplied amounts
    const { data: booking, error: bookingErr } = await admin
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .single();

    if (bookingErr || !booking) {
      throw new HttpError(404, 'Booking not found');
    }

    if (booking.customer_id !== user.id) {
      throw new HttpError(403, 'Only the booking customer can initiate payment');
    }

    if (booking.payment_status === 'paid') {
      throw new HttpError(409, 'Booking is already paid');
    }

    if (!['CONFIRMED', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED'].includes(booking.status)) {
      throw new HttpError(400, `Cannot pay for booking in status ${booking.status}`);
    }

    const amountPaise = Number(booking.total_paise);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new HttpError(400, 'Booking payable amount must be greater than zero');
    }

    // Check for any pending unapproved additional work quotes
    const { count: pendingAddCount } = await admin
      .from('worker_quotes')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', booking.id)
      .eq('status', 'additional_pending');

    if ((pendingAddCount ?? 0) > 0) {
      throw new HttpError(409, 'Please approve or decline pending additional work estimates before paying');
    }

    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() ?? '';
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() ?? '';
    const hasRazorpayCreds = razorpayKeyId.length > 0 && razorpayKeySecret.length > 0;

    let provider: 'razorpay' | 'sandbox' = 'sandbox';
    let mode: 'live' | 'sandbox' = 'sandbox';
    let providerOrderId = `order_sandbox_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    let metadata: Record<string, unknown> = {
      liveConfigured: false,
      notice: 'Razorpay credentials not configured; running in test sandbox boundary.',
    };

    if (hasRazorpayCreds) {
      const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
      const rzpPayload: Record<string, unknown> = {
        amount: amountPaise,
        currency: 'INR',
        receipt: booking.booking_number,
        notes: {
          booking_id: booking.id,
          booking_number: booking.booking_number,
          customer_id: user.id,
        },
      };

      // Razorpay Route split transfers are ONLY enabled after RBI PA/marketplace approval
      // and worker KYC linked account activation (never assumed automatic).
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(rzpPayload),
      });

      const rzpData = await rzpRes.json();
      if (!rzpRes.ok) {
        throw new HttpError(502, `Razorpay order creation failed: ${rzpData?.error?.description ?? rzpRes.statusText}`);
      }

      provider = 'razorpay';
      mode = 'live';
      providerOrderId = rzpData.id;
      metadata = {
        liveConfigured: true,
        keyId: razorpayKeyId,
        razorpayStatus: rzpData.status,
      };
    }

    const { data: order, error: insertErr } = await admin
      .from('payment_orders')
      .insert({
        idempotency_key: idempotencyKey,
        booking_id: booking.id,
        customer_id: user.id,
        provider,
        mode,
        provider_order_id: providerOrderId,
        amount_paise: amountPaise,
        currency: 'INR',
        receipt: booking.booking_number,
        status: 'created',
        metadata_json: metadata,
      })
      .select('*')
      .single();

    if (insertErr) throw new HttpError(400, insertErr.message);

    await admin
      .from('bookings')
      .update({ payment_status: 'order_created' })
      .eq('id', booking.id)
      .eq('payment_status', 'unpaid');

    return jsonResponse({
      order,
      liveConfigured: hasRazorpayCreds,
      checkoutConfig: hasRazorpayCreds
        ? {
            provider: 'razorpay',
            keyId: razorpayKeyId,
            orderId: providerOrderId,
            amountPaise,
            currency: 'INR',
            name: 'Workdo',
            description: `Payment for booking ${booking.booking_number}`,
          }
        : {
            provider: 'sandbox',
            orderId: providerOrderId,
            amountPaise,
            currency: 'INR',
            notice: 'Live Razorpay merchant keys are unconfigured. Sandbox test verification active.',
          },
    });
  } catch (err) {
    return handleEdgeError(err);
  }
});

