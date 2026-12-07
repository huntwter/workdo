import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe('Security, RLS, Edge Functions & Architecture Invariants', () => {
  it('never references SUPABASE_SERVICE_ROLE_KEY or RAZORPAY_KEY_SECRET in client src/', () => {
    const clientFiles = walkFiles(path.join(ROOT, 'src'));
    expect(clientFiles.length).toBeGreaterThan(20);

    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(content).not.toContain('RAZORPAY_KEY_SECRET');
      expect(content).not.toContain('RAZORPAY_WEBHOOK_SECRET');
    }
  });

  it('defines all 25 required PostgreSQL tables and enables RLS on all of them', () => {
    const migration2 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0002_core_tables.sql'),
      'utf8'
    );
    const migration4 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0004_rls_policies.sql'),
      'utf8'
    );

    const requiredTables = [
      'users',
      'user_profiles',
      'user_roles',
      'customer_addresses',
      'worker_profiles',
      'worker_documents',
      'service_categories',
      'worker_services',
      'worker_availability',
      'service_areas',
      'service_requests',
      'worker_quotes',
      'bookings',
      'booking_events',
      'booking_messages',
      'payment_orders',
      'payment_transactions',
      'platform_fee_configs',
      'worker_settlements',
      'refunds',
      'reviews',
      'disputes',
      'notifications',
      'support_tickets',
      'admin_audit_logs',
    ];

    for (const table of requiredTables) {
      expect(migration2).toMatch(new RegExp(`CREATE TABLE public\\.${table}\\b`));
      expect(migration4).toMatch(new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    }
  });

  it('enforces concurrency safety and anti-tampering in SQL migrations', () => {
    const migration3 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0003_indexes_and_functions.sql'),
      'utf8'
    );
    expect(migration3).toContain('idx_bookings_one_active_per_request');
    expect(migration3).toContain('FOR UPDATE');
    expect(migration3).toContain('guard_worker_profile_sensitive_columns');
    expect(migration3).toContain('guard_booking_direct_mutation');
    expect(migration3).toContain('is_booking_confirmed_for_worker');
  });

  it('verifies Edge Functions protect admin role, webhook raw signature, and idempotency', () => {
    const accountFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/auth-account-action/index.ts'),
      'utf8'
    );
    expect(accountFn).toContain("targetMode !== 'customer' && targetMode !== 'worker'");

    const webhookFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/payment-webhook/index.ts'),
      'utf8'
    );
    expect(webhookFn).toContain('await req.text()');
    expect(webhookFn).toContain('x-razorpay-signature');
    expect(webhookFn).toContain('timingSafeEqualHex');
    expect(webhookFn).toContain('payment_webhook_events');

    const adminFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/admin-actions/index.ts'),
      'utf8'
    );
    expect(adminFn).toContain('requireAdminUser');
    expect(adminFn).toContain('admin_audit_logs');
  });

  it('has native Android APK & AAB build configuration and excludes background location permission', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'));

    expect(appJson.expo.name).toBe('Workdo');
    expect(appJson.expo.android.package).toBe('com.workdo.app');
    expect(appJson.expo.android.blockedPermissions).toContain(
      'android.permission.ACCESS_BACKGROUND_LOCATION'
    );
    expect(easJson.build.preview.android.buildType).toBe('apk');
    expect(easJson.build.production.android.buildType).toBe('app-bundle');
  });
});

