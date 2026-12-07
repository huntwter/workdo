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
    const action = String(body?.action ?? 'dispatch_user_queued');

    if (action === 'dispatch_user_queued') {
      // Dispatches queued notifications ONLY for self, admin, or active booking/request counterparty
      const targetUserId = String(body?.targetUserId ?? user.id);

      if (targetUserId !== user.id) {
        const { data: adminRole } = await admin
          .from('user_roles')
          .select('role')
          .eq('user_id', user.id)
          .eq('role', 'admin')
          .maybeSingle();

        if (!adminRole) {
          const [{ count: sharedBooking }, { count: sharedReq }] = await Promise.all([
            admin
              .from('bookings')
              .select('id', { count: 'exact', head: true })
              .or(
                `and(customer_id.eq.${user.id},worker_id.eq.${targetUserId}),and(worker_id.eq.${user.id},customer_id.eq.${targetUserId})`
              ),
            admin
              .from('service_requests')
              .select('id', { count: 'exact', head: true })
              .eq('customer_id', user.id)
              .contains('matched_worker_ids', [targetUserId]),
          ]);
          if ((sharedBooking ?? 0) === 0 && (sharedReq ?? 0) === 0) {
            throw new HttpError(403, 'Not authorized to dispatch notifications for this user');
          }
        }
      }

      const { data: queued } = await admin
        .from('notifications')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('delivery_status', 'queued')
        .order('created_at', { ascending: true })
        .limit(20);

      if (!queued || queued.length === 0) {
        return jsonResponse({ sent: 0, skipped: 0 });
      }

      const { data: tokens } = await admin
        .from('user_push_tokens')
        .select('expo_push_token')
        .eq('user_id', targetUserId)
        .eq('is_active', true);

      if (!tokens || tokens.length === 0) {
        // Leave delivery_status as 'queued' / in-app; NEVER claim push delivered when no token exists
        return jsonResponse({
          sent: 0,
          pendingInApp: queued.length,
          notice: 'No active push token registered; stored as in-app notification.',
        });
      }

      let sentCount = 0;
      let failedCount = 0;

      for (const notif of queued) {
        const messages = tokens.map((t: { expo_push_token: string }) => ({
          to: t.expo_push_token,
          sound: 'default',
          title: notif.title,
          body: notif.body,
          data: notif.data_json ?? {},
        }));

        try {
          const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(messages),
          });
          const expoJson = await expoRes.json();
          const firstTicket = Array.isArray(expoJson?.data) ? expoJson.data[0] : null;

          if (expoRes.ok && firstTicket?.status === 'ok') {
            // Only mark 'sent' (awaiting Expo receipt for 'delivered'!)
            await admin
              .from('notifications')
              .update({
                delivery_status: 'sent',
                provider_ticket_id: firstTicket.id ?? null,
              })
              .eq('id', notif.id);
            sentCount++;
          } else {
            await admin
              .from('notifications')
              .update({
                delivery_status: 'failed',
                provider_error: firstTicket?.message ?? expoRes.statusText,
              })
              .eq('id', notif.id);
            failedCount++;
          }
        } catch (err) {
          await admin
            .from('notifications')
            .update({
              delivery_status: 'failed',
              provider_error: err instanceof Error ? err.message : 'Push network error',
            })
            .eq('id', notif.id);
          failedCount++;
        }
      }

      return jsonResponse({ sent: sentCount, failed: failedCount });
    }

    if (action === 'check_receipts') {
      const { data: sentNotifs } = await admin
        .from('notifications')
        .select('id, provider_ticket_id')
        .eq('user_id', user.id)
        .eq('delivery_status', 'sent')
        .not('provider_ticket_id', 'is', null)
        .limit(50);

      if (!sentNotifs || sentNotifs.length === 0) {
        return jsonResponse({ checked: 0, delivered: 0 });
      }

      const ids = sentNotifs.map((n: { provider_ticket_id: string }) => n.provider_ticket_id);
      const receiptRes = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });

      const receiptJson = await receiptRes.json();
      const receipts = receiptJson?.data ?? {};
      let delivered = 0;

      for (const n of sentNotifs) {
        const rec = receipts[n.provider_ticket_id];
        if (rec?.status === 'ok') {
          await admin
            .from('notifications')
            .update({ delivery_status: 'delivered' })
            .eq('id', n.id);
          delivered++;
        } else if (rec?.status === 'error') {
          await admin
            .from('notifications')
            .update({ delivery_status: 'failed', provider_error: rec.message ?? 'Expo receipt error' })
            .eq('id', n.id);
        }
      }

      return jsonResponse({ checked: sentNotifs.length, delivered });
    }

    throw new HttpError(400, 'Unsupported notification action');
  } catch (err) {
    return handleEdgeError(err);
  }
});
