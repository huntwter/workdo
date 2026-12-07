import {
  corsHeaders,
  handleEdgeError,
  HttpError,
  jsonResponse,
  requireAdminUser,
} from '../_shared/common.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user: adminUser, admin } = await requireAdminUser(req);
    const body = await req.json();
    const action = String(body?.action ?? '');

    const writeAudit = async (
      auditAction: string,
      targetTable: string,
      targetId: string,
      beforeJson: unknown,
      afterJson: unknown,
      reason?: string
    ) => {
      await admin.from('admin_audit_logs').insert({
        admin_id: adminUser.id,
        action: auditAction,
        target_table: targetTable,
        target_id: targetId,
        before_json: beforeJson ?? null,
        after_json: afterJson ?? null,
        reason: reason ?? null,
      });
    };

    if (action === 'review_worker') {
      const workerId = String(body?.workerId ?? '');
      const status = String(body?.status ?? '');
      const notes = String(body?.notes ?? '').trim();

      if (!workerId || !['under_review', 'approved', 'rejected', 'suspended'].includes(status)) {
        throw new HttpError(400, 'Valid workerId and verification status are required');
      }

      const { data: before } = await admin
        .from('worker_profiles')
        .select('*')
        .eq('user_id', workerId)
        .single();
      if (!before) throw new HttpError(404, 'Worker profile not found');

      const { data: after, error } = await admin
        .from('worker_profiles')
        .update({
          verification_status: status,
          verification_notes: notes || null,
          verified_at: status === 'approved' ? new Date().toISOString() : before.verified_at,
          verified_by: adminUser.id,
        })
        .eq('user_id', workerId)
        .select('*')
        .single();

      if (error) throw new HttpError(400, error.message);

      if (status === 'approved' || status === 'rejected') {
        await admin
          .from('worker_documents')
          .update({
            status,
            reviewed_by: adminUser.id,
            reviewed_at: new Date().toISOString(),
            reviewer_notes: notes || null,
          })
          .eq('worker_id', workerId);
      }

      await writeAudit('worker_verification_' + status, 'worker_profiles', workerId, before, after, notes);

      await admin.from('notifications').insert({
        user_id: workerId,
        type: 'worker_verification',
        title: `Worker profile ${status.replace('_', ' ')}`,
        body: notes || `Your Workdo professional profile status is now ${status.replace('_', ' ')}.`,
        data_json: { verification_status: status },
      });

      return jsonResponse({ worker: after });
    }

    if (action === 'get_worker_document_url') {
      const storagePath = String(body?.storagePath ?? '').trim();
      if (!storagePath || storagePath.includes('..')) {
        throw new HttpError(400, 'Valid storagePath required');
      }
      const { data: docRow } = await admin
        .from('worker_documents')
        .select('id')
        .eq('storage_path', storagePath)
        .maybeSingle();
      if (!docRow) {
        throw new HttpError(404, 'Worker document record not found');
      }
      const { data, error } = await admin.storage
        .from('worker-documents')
        .createSignedUrl(storagePath, 120);
      if (error) throw new HttpError(400, error.message);
      await writeAudit('view_worker_document', 'worker_documents', storagePath, null, { signed: true });
      return jsonResponse({ signedUrl: data.signedUrl });
    }

    if (action === 'manage_user_status') {
      const targetUserId = String(body?.userId ?? '');
      const status = String(body?.status ?? '');
      const reason = String(body?.reason ?? '').trim();
      if (!targetUserId || !['active', 'suspended'].includes(status)) {
        throw new HttpError(400, 'Valid userId and status (active/suspended) required');
      }
      const { data: before } = await admin.from('users').select('*').eq('id', targetUserId).single();
      const { data: after, error } = await admin
        .from('users')
        .update({ account_status: status })
        .eq('id', targetUserId)
        .select('*')
        .single();
      if (error) throw new HttpError(400, error.message);
      await writeAudit('manage_user_status', 'users', targetUserId, before, after, reason);
      return jsonResponse({ user: after });
    }

    if (action === 'update_fee_config') {
      const categoryId = body?.categoryId ? String(body.categoryId) : null;
      const commissionBps = Number(body?.commissionBps);
      const paymentFeeBps = Number(body?.paymentFeeBps ?? 0);
      const taxBps = Number(body?.taxBps ?? 0);
      const minCommissionPaise = Number(body?.minCommissionPaise ?? 0);

      if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 4000) {
        throw new HttpError(400, 'commissionBps must be between 0 (0%) and 4000 (40%)');
      }

      const deactivateQuery = admin
        .from('platform_fee_configs')
        .update({ is_active: false })
        .eq('is_active', true);

      if (categoryId) {
        await deactivateQuery.eq('category_id', categoryId);
      } else {
        await deactivateQuery.is('category_id', null);
      }

      const { data: created, error } = await admin
        .from('platform_fee_configs')
        .insert({
          category_id: categoryId,
          commission_bps: commissionBps,
          payment_fee_bps: paymentFeeBps,
          tax_bps: taxBps,
          min_commission_paise: minCommissionPaise,
          is_active: true,
          updated_by: adminUser.id,
        })
        .select('*')
        .single();

      if (error) throw new HttpError(400, error.message);
      await writeAudit('update_fee_config', 'platform_fee_configs', created.id, null, created);
      return jsonResponse({ feeConfig: created });
    }

    if (action === 'settle_worker_payout') {
      const settlementId = String(body?.settlementId ?? '');
      const payoutReference = String(body?.payoutReference ?? '').trim();
      const notes = String(body?.notes ?? '').trim();
      if (!settlementId || !payoutReference) {
        throw new HttpError(400, 'settlementId and payoutReference are required');
      }

      const { data: before } = await admin
        .from('worker_settlements')
        .select('*')
        .eq('id', settlementId)
        .single();
      if (!before) throw new HttpError(404, 'Settlement record not found');
      if (before.status === 'settled') {
        throw new HttpError(409, 'Settlement already marked settled');
      }

      const { data: after, error } = await admin
        .from('worker_settlements')
        .update({
          status: 'settled',
          payout_reference: payoutReference,
          notes: notes || before.notes,
          settled_by: adminUser.id,
          settled_at: new Date().toISOString(),
        })
        .eq('id', settlementId)
        .select('*')
        .single();

      if (error) throw new HttpError(400, error.message);
      await writeAudit('settle_worker_payout', 'worker_settlements', settlementId, before, after, payoutReference);

      await admin.from('notifications').insert({
        user_id: before.worker_id,
        type: 'settlement_update',
        title: 'Settlement completed',
        body: `Payout ₹${(before.net_payable_paise / 100).toFixed(2)} settled (Ref: ${payoutReference}).`,
        data_json: { settlement_id: settlementId },
      });

      return jsonResponse({ settlement: after });
    }

    if (action === 'resolve_dispute') {
      const disputeId = String(body?.disputeId ?? '');
      const resolutionStatus = String(body?.status ?? '');
      const resolutionNotes = String(body?.resolutionNotes ?? '').trim();
      const targetBookingStatus = String(body?.bookingStatus ?? 'COMPLETED');
      const refundPaise = Number(body?.refundPaise ?? 0);

      if (
        !disputeId ||
        !['resolved_customer', 'resolved_worker', 'resolved_split', 'closed'].includes(resolutionStatus) ||
        !['COMPLETED', 'CANCELLED'].includes(targetBookingStatus) ||
        !Number.isInteger(refundPaise) ||
        refundPaise < 0
      ) {
        throw new HttpError(400, 'Invalid dispute resolution parameters');
      }

      const { data: dispute } = await admin.from('disputes').select('*').eq('id', disputeId).single();
      if (!dispute) throw new HttpError(404, 'Dispute not found');

      const { data: updatedDispute, error } = await admin
        .from('disputes')
        .update({
          status: resolutionStatus,
          resolution_notes: resolutionNotes,
          resolved_by: adminUser.id,
          resolved_at: new Date().toISOString(),
        })
        .eq('id', disputeId)
        .select('*')
        .single();
      if (error) throw new HttpError(400, error.message);

      const { data: booking } = await admin
        .from('bookings')
        .select('*')
        .eq('id', dispute.booking_id)
        .single();

      if (booking && booking.status === 'DISPUTED') {
        await admin
          .from('bookings')
          .update({
            status: targetBookingStatus,
            completion_confirmed_at:
              targetBookingStatus === 'COMPLETED' ? new Date().toISOString() : booking.completion_confirmed_at,
            completion_confirmed_by:
              targetBookingStatus === 'COMPLETED' ? adminUser.id : booking.completion_confirmed_by,
          })
          .eq('id', booking.id);
        if (targetBookingStatus === 'COMPLETED') {
          const { data: wp } = await admin
            .from('worker_profiles')
            .select('total_completed_jobs')
            .eq('user_id', booking.worker_id)
            .single();
          if (wp) {
            await admin
              .from('worker_profiles')
              .update({ total_completed_jobs: (wp.total_completed_jobs ?? 0) + 1 })
              .eq('user_id', booking.worker_id);
          }
        }
        await admin.from('booking_events').insert({
          booking_id: booking.id,
          previous_status: 'DISPUTED',
          new_status: targetBookingStatus,
          actor_id: adminUser.id,
          actor_role: 'admin',
          note: `Dispute resolved (${resolutionStatus}): ${resolutionNotes}`,
        });
      }

      if (refundPaise > 0 && booking) {
        const { data: tx } = await admin
          .from('payment_transactions')
          .select('*')
          .eq('booking_id', booking.id)
          .eq('status', 'captured')
          .maybeSingle();
        if (tx) {
          await admin.from('refunds').insert({
            payment_transaction_id: tx.id,
            booking_id: booking.id,
            requested_by: dispute.raised_by,
            processed_by: adminUser.id,
            amount_paise: Math.min(refundPaise, tx.amount_paise),
            reason: resolutionNotes || `Dispute resolution (${resolutionStatus})`,
            status: tx.mode === 'sandbox' ? 'processed' : 'requested',
            processed_at: tx.mode === 'sandbox' ? new Date().toISOString() : null,
          });
          await admin
            .from('bookings')
            .update({
              payment_status: refundPaise >= tx.amount_paise ? 'refunded' : 'partially_refunded',
            })
            .eq('id', booking.id);
          await admin
            .from('worker_settlements')
            .update({ status: refundPaise >= tx.amount_paise ? 'reversed' : 'on_hold' })
            .eq('booking_id', booking.id);
        }
      }

      await writeAudit('resolve_dispute', 'disputes', disputeId, dispute, updatedDispute, resolutionNotes);
      return jsonResponse({ dispute: updatedDispute });
    }

    if (action === 'upsert_category') {
      const payload = {
        id: body?.id || undefined,
        slug: String(body?.slug ?? '').trim(),
        name: String(body?.name ?? '').trim(),
        icon_name: String(body?.iconName ?? 'construct-outline'),
        description: String(body?.description ?? ''),
        default_pricing_type: body?.defaultPricingType === 'fixed' ? 'fixed' : 'quotation',
        base_visit_fee_paise: Number(body?.baseVisitFeePaise ?? 19900),
        starting_price_paise: Number(body?.startingPricePaise ?? 29900),
        is_popular: Boolean(body?.isPopular ?? false),
        is_active: body?.isActive !== false,
      };
      const { data: cat, error } = await admin
        .from('service_categories')
        .upsert(payload)
        .select('*')
        .single();
      if (error) throw new HttpError(400, error.message);
      await writeAudit('upsert_category', 'service_categories', cat.id, null, cat);
      return jsonResponse({ category: cat });
    }

    if (action === 'upsert_service_area') {
      const pinPrefix = String(body?.pinCodePrefix ?? '').trim();
      const radiusKm = Number(body?.radiusKm ?? 25);
      if (!/^[1-9][0-9]{2,5}$/.test(pinPrefix)) {
        throw new HttpError(400, 'pinCodePrefix must be 3-6 digits starting with 1-9');
      }
      if (!Number.isInteger(radiusKm) || radiusKm < 1 || radiusKm > 150) {
        throw new HttpError(400, 'radiusKm must be between 1 and 150');
      }
      const payload = {
        id: body?.id || undefined,
        city: String(body?.city ?? '').trim(),
        state: String(body?.state ?? '').trim(),
        area_name: String(body?.areaName ?? '').trim(),
        pin_code_prefix: pinPrefix,
        center_lat: Number(body?.centerLat ?? 12.9716),
        center_lng: Number(body?.centerLng ?? 77.5946),
        radius_km: radiusKm,
        is_active: body?.isActive !== false,
      };
      const { data: area, error } = await admin
        .from('service_areas')
        .upsert(payload)
        .select('*')
        .single();
      if (error) throw new HttpError(400, error.message);
      await writeAudit('upsert_service_area', 'service_areas', area.id, null, area);
      return jsonResponse({ serviceArea: area });
    }

    if (action === 'reconcile_payments') {
      const [paidBookingsRes, capturedTxRes, settlementsRes] = await Promise.all([
        admin.from('bookings').select('id, booking_number, subtotal_paise, worker_net_paise').eq('payment_status', 'paid'),
        admin.from('payment_transactions').select('id, booking_id, amount_paise').eq('status', 'captured'),
        admin.from('worker_settlements').select('id, booking_id, net_payable_paise, status'),
      ]);

      const paidBookings = (paidBookingsRes.data ?? []) as {
        id: string;
        booking_number: string;
        subtotal_paise: number;
        worker_net_paise: number;
      }[];
      const capturedTx = (capturedTxRes.data ?? []) as {
        id: string;
        booking_id: string;
        amount_paise: number;
      }[];
      const settlements = (settlementsRes.data ?? []) as {
        id: string;
        booking_id: string;
        net_payable_paise: number;
        status: string;
      }[];

      const txByBooking = new Map(capturedTx.map((t) => [t.booking_id, t]));
      const settleByBooking = new Map(settlements.map((s) => [s.booking_id, s]));

      const missingTxBookings = paidBookings
        .filter((b) => !txByBooking.has(b.id))
        .map((b) => b.booking_number);
      const missingSettlementBookings = paidBookings
        .filter((b) => !settleByBooking.has(b.id))
        .map((b) => b.booking_number);

      const report = {
        checkedAt: new Date().toISOString(),
        paidBookingsCount: paidBookings.length,
        capturedTransactionsCount: capturedTx.length,
        settlementsCount: settlements.length,
        missingTransactionBookings: missingTxBookings,
        missingSettlementBookings: missingSettlementBookings,
        healthy: missingTxBookings.length === 0 && missingSettlementBookings.length === 0,
      };

      await writeAudit('reconcile_payments', 'payment_transactions', 'ledger', null, report);
      return jsonResponse({ report });
    }

    throw new HttpError(400, 'Unsupported admin action');
  } catch (err) {
    return handleEdgeError(err);
  }
});
