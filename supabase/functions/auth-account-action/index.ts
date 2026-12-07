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
    const action = String(body?.action ?? '');

    if (action === 'switch_role_mode') {
      const targetMode = String(body?.roleMode ?? '');
      // Normal users can never switch into admin mode
      if (targetMode !== 'customer' && targetMode !== 'worker') {
        throw new HttpError(403, 'Invalid or unauthorized role mode');
      }

      const { data: roleRow } = await admin
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', targetMode)
        .maybeSingle();

      if (!roleRow) {
        throw new HttpError(403, `User does not hold the ${targetMode} role`);
      }

      const { data: profile, error } = await admin
        .from('user_profiles')
        .update({ active_role_mode: targetMode })
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error) throw new HttpError(400, error.message);
      return jsonResponse({ profile });
    }

    if (action === 'register_push_token') {
      const token = String(body?.expoPushToken ?? '').trim();
      const platform = String(body?.platform ?? 'android');
      if (!/^Expo(nent)?PushToken\[.+\]$/.test(token)) {
        throw new HttpError(400, 'Invalid Expo push token format');
      }
      if (platform !== 'android' && platform !== 'ios') {
        throw new HttpError(400, 'Platform must be android or ios');
      }

      const { error } = await admin.from('user_push_tokens').upsert(
        {
          user_id: user.id,
          expo_push_token: token,
          platform,
          is_active: true,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'expo_push_token' }
      );
      if (error) throw new HttpError(400, error.message);
      return jsonResponse({ registered: true });
    }

    if (action === 'request_account_deletion') {
      const reason = String(body?.reason ?? 'User requested deletion').slice(0, 500);

      // Check for active non-terminal bookings
      const { count } = await admin
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .or(`customer_id.eq.${user.id},worker_id.eq.${user.id}`)
        .in('status', [
          'CONFIRMED',
          'WORKER_EN_ROUTE',
          'ARRIVED',
          'IN_PROGRESS',
          'AWAITING_CUSTOMER_CONFIRMATION',
          'DISPUTED',
        ]);

      if ((count ?? 0) > 0) {
        throw new HttpError(
          409,
          'You have active or disputed bookings. Please complete or resolve them before requesting account deletion.'
        );
      }

      const nowIso = new Date().toISOString();
      const { error } = await admin
        .from('users')
        .update({
          account_status: 'deletion_requested',
          deletion_requested_at: nowIso,
          deletion_reason: reason,
        })
        .eq('id', user.id);

      if (error) throw new HttpError(400, error.message);

      await admin.from('support_tickets').insert({
        user_id: user.id,
        category: 'account',
        subject: 'Account Deletion Request',
        description: `User requested account deletion. Reason: ${reason}`,
        status: 'open',
      });

      return jsonResponse({
        status: 'deletion_requested',
        deletion_requested_at: nowIso,
      });
    }

    throw new HttpError(400, 'Unsupported account action');
  } catch (err) {
    return handleEdgeError(err);
  }
});

