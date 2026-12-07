import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

describe('Red-Team Security & Concurrency Regression Suite', () => {
  it('enforces P0 database hardening in migration 0008 (OTP isolation, email PII lock, storage object scoping, double-capture index)', () => {
    const mig8 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0008_redteam_security_hardening.sql'),
      'utf8'
    );

    // 1. Double-capture prevention partial unique index
    expect(mig8).toContain('idx_payment_tx_one_captured_per_booking');
    expect(mig8).toContain("WHERE status = 'captured'");

    // 2. Scoped user_profiles RLS + safe public review RPC (no email leak)
    expect(mig8).toContain('DROP POLICY IF EXISTS user_profiles_select_authenticated');
    expect(mig8).toContain('user_profiles_select_scoped');
    expect(mig8).toContain('get_worker_public_reviews');
    expect(mig8).toContain('trg_guard_user_profile_role_mode');

    // 3. Customer completion OTP isolated from worker-readable tables
    expect(mig8).toContain('CREATE TABLE IF NOT EXISTS public.booking_customer_secrets');
    expect(mig8).toContain('ALTER TABLE public.booking_customer_secrets ENABLE ROW LEVEL SECURITY');
    expect(mig8).toContain('booking_customer_secrets_select');

    // 4. Exact photo object scoping in storage policy
    expect(mig8).toContain('name = ANY(sr.photo_urls)');

    // 5. Cross-category/worker service validation, post-payment additional work lock & scoped idempotency
    expect(mig8).toContain('v_existing.customer_id <> v_uid');
    expect(mig8).toContain('category_id = p_category_id');
    expect(mig8).toContain('Line items cannot be negative');
    expect(mig8).toContain('CREATE OR REPLACE FUNCTION public.respond_to_quote');
    expect(mig8).toContain("v_booking.payment_status IN ('paid', 'partially_refunded', 'refunded')");
  });

  it('prevents cross-user idempotency key theft, double payments, and webhook FK bugs in Edge Functions', () => {
    const createOrderFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/payment-create-order/index.ts'),
      'utf8'
    );
    expect(createOrderFn).toContain('existingOrder.customer_id !== user.id');
    expect(createOrderFn).toContain('existingOrder.booking_id !== bookingId');
    expect(createOrderFn).toContain("existingOrder.status === 'paid'");
    expect(createOrderFn).toContain('checkoutConfig: existingIsLive');

    const verifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/payment-verify/index.ts'),
      'utf8'
    );
    expect(verifyFn).toContain("booking.payment_status === 'paid'");
    expect(verifyFn).toContain("rzpPay.currency !== 'INR'");
    expect(verifyFn).toContain('rzpPay.order_id !== order.provider_order_id');

    const webhookFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/payment-webhook/index.ts'),
      'utf8'
    );
    expect(webhookFn).toContain('refund.processed');
    expect(webhookFn).toContain('amountPaise === Number(order.amount_paise)');
    expect(webhookFn).toContain('requested_by: bookingRow.customer_id');
    expect(webhookFn).not.toContain('requested_by: tx.booking_id');
    expect(webhookFn).not.toContain('.catch(() => {})');

    const notifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/send-notification/index.ts'),
      'utf8'
    );
    expect(notifyFn).toContain('Not authorized to dispatch notifications for this user');

    const adminFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/admin-actions/index.ts'),
      'utf8'
    );
    expect(adminFn).toContain("storagePath.includes('..')");
    expect(adminFn).toContain('Worker document record not found');
    expect(adminFn).toContain('!Number.isInteger(refundPaise)');
    expect(adminFn).toContain('refundPaise < 0');
    expect(fs.existsSync(path.join(ROOT, 'supabase/functions/tsconfig.json'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'supabase/functions/deno.d.ts'))).toBe(true);
  });

  it('avoids raw UTC date slicing in booking/worker flows', () => {
    for (const relPath of [
      'src/app/booking/create.tsx',
      'src/app/booking/[id].tsx',
      'src/app/(worker)/index.tsx',
    ]) {
      const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      expect(content).not.toContain('.toISOString().slice(0, 10)');
      expect(content).toContain('getIstDateKey');
    }
  });

  it('blocks unnecessary microphone & background location permissions in Android config', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    expect(appJson.expo.android.blockedPermissions).toContain(
      'android.permission.ACCESS_BACKGROUND_LOCATION'
    );
    expect(appJson.expo.android.blockedPermissions).toContain(
      'android.permission.RECORD_AUDIO'
    );
  });
});
