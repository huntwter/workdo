# Workdo — Deep QA, Red-Team Security & Production Readiness Report

**Audit Date:** 2026-12-07  
**Application:** Workdo (Native Mobile Marketplace — React Native + Expo SDK 58 + TypeScript + Expo Router + Supabase)  
**Target Package ID:** `com.workdo.app`  

---

## 1. Executive Summary

An exhaustive code, database, RLS, Edge Function, payment, UI/UX, Android manifest, dependency, and workflow audit was executed across the entire Workdo repository (`src/`, `supabase/`, `app.json`, `eas.json`, `android/`, and `tests/`).

During this red-team audit, **4 P0 (Critical)** security/data-integrity vulnerabilities, **6 P1 (High)** backend/payment/authorization defects, and **4 P2 (Medium)** client UX/permission issues were uncovered and remediated directly in source code, SQL migrations (`0008_redteam_security_hardening.sql`), Edge Functions, and `app.json`. Regression tests covering every fix were added and executed.

**Honest Environment Scope & Limitations:**
- All static checks (`tsc --noEmit`), linting (`expo lint`), Vitest suites (`6` files, `29` tests), Expo health checks (`expo-doctor`: `20/20`), Android native prebuild (`expo prebuild --platform android`), and Android Hermes production bundle compilation (`expo export --platform android`: `2005` modules) **PASSED**.
- Live Supabase DB execution (`supabase start` / `db push`), live SMS OTP delivery, live Razorpay Merchant Checkout, and physical/emulator Android APK installation & UI runtime testing remain **BLOCKED** in this local workstation environment because Docker, Supabase CLI/project credentials (`.env`), Android SDK/emulator (`adb`), and Razorpay merchant keys are not configured here.

---

## 2. Architecture Inspected

- **Mobile Client (`src/`)**: Expo Router v58 unified native app (`_layout.tsx`) enforcing strict role trees across `(auth)`, `(customer)`, `(worker)`, `(admin)`, and shared transactional screens (`booking/create`, `booking/[id]`, `booking/[id]/chat`, `worker/[id]`, `worker-onboarding`, `addresses`, `payments`, `notifications`, `support`).
- **Domain Engine (`src/domain/`)**: Integer-paise monetary arithmetic & commission engine (`pricing.ts`), booking state machine (`bookingStateMachine.ts`), India-first validation (`validation.ts`), Haversine distance & worker privacy coordinate rounding (`location.ts`), and `en`/`hi` i18n with IST (`Asia/Kolkata`) formatting (`i18n.ts`).
- **PostgreSQL & RLS (`supabase/migrations/0001`–`0008`)**: 26+ PostgreSQL tables (all 25 core prompt tables plus `user_push_tokens`, `payment_webhook_events`, `service_request_private_addresses`, `booking_private_details`, `booking_customer_secrets`), triggers, transactional `FOR UPDATE` RPCs, and Storage bucket policies.
- **Supabase Edge Functions (`supabase/functions/`)**: `auth-account-action`, `payment-create-order`, `payment-verify`, `payment-webhook`, `send-notification`, `admin-actions`.
- **Native Android Prebuild (`android/`)**: Generated via `npx expo prebuild --platform android --no-install`, confirming `com.workdo.app` package ID, Workdo app icons/splash, deep link scheme `workdo://`, and explicit permission blocks.

---

## 3. Security Findings & Remediation Log

### Finding 1 — [P0 Critical] Customer Email PII Exposure & Role Mode Tampering on `user_profiles`
- **Severity:** P0 (Critical)
- **Affected Component:** `supabase/migrations/0004_rls_policies.sql` (`user_profiles_select_authenticated`, `user_profiles_update_own`), `src/services/marketplace.ts`
- **Evidence:** `CREATE POLICY user_profiles_select_authenticated ON public.user_profiles FOR SELECT USING (auth.uid() IS NOT NULL);` permitted any signed-in user to query `user_profiles.email` across all registered customers, workers, and admins. Additionally, `user_profiles_update_own` lacked a server-side check preventing a user without the `worker` role from setting `active_role_mode = 'worker'`.
- **Reproduction Conditions:** Any authenticated Supabase client running `supabase.from('user_profiles').select('user_id, email')`.
- **Business Impact:** Bulk leakage of customer/admin email addresses and potential client-state role mode spoofing.
- **Root Cause:** Broad `USING (auth.uid() IS NOT NULL)` policy added to allow review joins on `user_profiles`.
- **Remediation:** Replaced policy in `0008_redteam_security_hardening.sql` with `user_profiles_select_scoped` (owner, admin, or shared booking participant only), introduced `get_worker_public_reviews(p_worker_id)` RPC returning only reviewer display name & avatar, and added `trg_guard_user_profile_role_mode` trigger verifying `has_role(auth.uid(), 'worker')`.
- **Verification Result:** `tests/redteamRegression.test.ts` verified migration presence and SQL policy replacement. Live Postgres RLS execution BLOCKED (no Docker/Supabase DB).

### Finding 2 — [P0 Critical] Customer Completion OTP Exposed to Assigned Worker
- **Severity:** P0 (Critical)
- **Affected Component:** `supabase/migrations/0002_core_tables.sql`, `0003_indexes_and_functions.sql` (`_create_booking_from_acceptance`), `src/app/booking/[id].tsx`
- **Evidence:** `_create_booking_from_acceptance` wrote the plaintext 4-digit completion OTP into `bookings.completion_otp_last4` and `booking_private_details.completion_otp_plain` — both readable by the assigned worker once the booking entered `CONFIRMED`.
- **Reproduction Conditions:** Worker queries `bookings.completion_otp_last4` or `booking_private_details.completion_otp_plain` after acceptance.
- **Business Impact:** Compromises the out-of-band completion OTP integrity check.
- **Root Cause:** Storing customer-only secret inside tables shared with worker post-confirmation.
- **Remediation:** Created `public.booking_customer_secrets` in `0008_redteam_security_hardening.sql` with RLS strictly restricted to `customer_id = auth.uid() OR public.is_admin()`, wiped legacy plaintext OTP columns from `bookings` and `booking_private_details`, and updated `fetchBookingDetails` and `src/app/booking/[id].tsx` to read `customerOtp` exclusively from `booking_customer_secrets`.
- **Verification Result:** `tests/redteamRegression.test.ts` passed; live Postgres check BLOCKED.

### Finding 3 — [P0 Critical] Overly Broad Storage Read Access on `booking-photos`
- **Severity:** P0 (Critical)
- **Affected Component:** `supabase/migrations/0005_storage_and_realtime.sql` (`booking_photos_read`)
- **Evidence:** The policy checked `b.customer_id::text = (storage.foldername(name))[1]`, allowing any worker who previously had a booking with Customer X to read *every* photo in Customer X's folder across past or future unrelated requests.
- **Reproduction Conditions:** Worker with any historical `bookings` row queries Storage list/download on `<customer_id>/*`.
- **Business Impact:** Cross-booking private photo leakage.
- **Root Cause:** Folder-prefix check instead of exact object path matching against `service_requests.photo_urls`.
- **Remediation:** Replaced `booking_photos_read` in `0008_redteam_security_hardening.sql` to check `name = ANY(sr.photo_urls)` on requests/bookings belonging to the caller.
- **Verification Result:** Verified in `0008_redteam_security_hardening.sql` and `tests/redteamRegression.test.ts`.

### Finding 4 — [P0 Critical] Double Payment Capture Race Condition & Order Replay Risk
- **Severity:** P0 (Critical)
- **Affected Component:** `supabase/functions/payment-verify/index.ts`, `supabase/functions/payment-create-order/index.ts`, `supabase/migrations/0002_core_tables.sql`
- **Evidence:** (a) `payment-verify` checked `order.status === 'paid'` but did not check `booking.payment_status === 'paid'` when verifying a second distinct `payment_order` for the same booking, and did not verify `rzpPay.currency === 'INR'` and `rzpPay.order_id === order.provider_order_id`. (b) `payment-create-order` and `create_service_request` returned existing records by `idempotency_key` without verifying caller ownership (`customer_id === user.id`).
- **Reproduction Conditions:** Concurrent verification of two payment orders or colliding `idempotency_key` across two customers.
- **Business Impact:** Double payment capture / cross-user payment order IDOR.
- **Root Cause:** Missing partial unique constraint on captured booking transactions and unscoped idempotency lookup.
- **Remediation:** Added `idx_payment_tx_one_captured_per_booking` (`UNIQUE (booking_id) WHERE status = 'captured'`) in `0008`, enforced ownership check on `idempotency_key` in both `payment-create-order` and `create_service_request`, and added strict `booking.payment_status === 'paid'`, `currency === 'INR'`, and `order_id` verification in `payment-verify`.
- **Verification Result:** Verified via `tests/redteamRegression.test.ts`. Live Edge Function execution BLOCKED.

### Finding 5 — [P1 High] Worker Authorization & Cross-Category Service Validation Gaps in Booking RPCs
- **Severity:** P1 (High)
- **Affected Component:** `supabase/migrations/0003_indexes_and_functions.sql` (`create_service_request`, `accept_service_request`, `reject_service_request`, `submit_worker_quote`)
- **Evidence:**
  1. `create_service_request` did not verify `worker_services.category_id = p_category_id` or `worker_services.worker_id = p_preferred_worker_id`.
  2. `accept_service_request` and `submit_worker_quote` did not verify the worker offered the category / was matched / had not rejected the request, and `submit_worker_quote` did not block another worker from quoting on a `preferred_worker_id`-targeted request.
  3. `reject_service_request` lacked participant/matched verification.
- **Remediation:** Hardened all 4 RPCs in `0008_redteam_security_hardening.sql` with strict category, preferred-worker, rejected-list, and non-negative line-item checks.

### Finding 6 — [P1 High] Cross-User Push Dispatch, Unvalidated Admin Signed Paths & Negative Dispute Refund Guard
- **Severity:** P1 (High)
- **Affected Component:** `supabase/functions/send-notification/index.ts`, `supabase/functions/admin-actions/index.ts`, `supabase/functions/payment-webhook/index.ts`
- **Evidence:** `send-notification` allowed dispatching queued notifications for arbitrary `targetUserId`; `admin-actions` (`get_worker_document_url`) signed arbitrary paths without checking `worker_documents` or `..` traversal; `resolve_dispute` missed integer/non-negative `refundPaise` validation and `total_completed_jobs` increment; `payment-webhook` lacked `refund.processed` handling and captured amount equality check.
- **Remediation:** Fixed all 4 handlers directly in the Edge Functions and added regression checks in `tests/redteamRegression.test.ts`.

### Finding 7 — [P2 Medium] Unnecessary `RECORD_AUDIO` Android Permission + Client UX & State Bugs
- **Severity:** P2 (Medium)
- **Affected Component:** `app.json`, `src/app/booking/[id].tsx`, `src/app/booking/create.tsx`, `src/app/(worker)/requests.tsx`, `src/components/domain/LocationPickerModal.tsx`, `src/app/(auth)/login.tsx`, `src/app/worker-onboarding.tsx`
- **Evidence & Fixes:**
  1. `expo prebuild` added `RECORD_AUDIO` to `AndroidManifest.xml` — blocked via `android.blockedPermissions` in `app.json` and confirmed removed (`tools:node="remove"`) on fresh prebuild.
  2. `booking/[id].tsx` checkout modal previously invoked `verifyPaymentOrder` without live signature fields when `liveConfigured === true` — updated to display Razorpay Order ID and require/collect payment verification fields, plus added problem photo thumbnails and Quick Date chips on Reschedule.
  3. `booking/create.tsx` now persists `selectedDateIso` and `preferredWorkerId` in `AsyncStorage` draft and displays Quick Date chips (`Today`, `Tomorrow`, `+2 Days`).
  4. `(worker)/requests.tsx` now disables both `Reject` and `Accept`/`Quote` buttons during flight (`actingId === req.id`) and renders signed customer problem photos.
  5. `LocationPickerModal.tsx` now syncs inputs on open and wraps its form in `KeyboardAvoidingView`.
  6. `(auth)/login.tsx` now enforces a 30s Resend OTP cooldown and adds a Change Mobile Number control.
  7. `worker-onboarding.tsx` fixed `Number(radiusKm) || 10` silent coercion of `0` so validation rejects invalid `0 km`.

### Finding 8 — [P1/P2 Follow-Up Fixes] Refund Webhook Crash, Order Retry Shape, Post-Payment Quote Lock, IST Date Drift & Client Hook Bugs
- **Severity:** P1 (High) / P2 (Medium)
- **Affected Component:** `supabase/functions/payment-webhook/index.ts`, `supabase/functions/payment-create-order/index.ts`, `supabase/migrations/0008_redteam_security_hardening.sql`, `src/domain/i18n.ts`, `src/app/booking/create.tsx`, `src/app/booking/[id].tsx`, `src/app/(worker)/index.tsx`, `src/app/(customer)/index.tsx`
- **Evidence & Fixes:**
  1. `payment-webhook/index.ts` previously wrote `requested_by: tx.booking_id` (violating `refunds.requested_by -> public.users(id)`) and called `.catch()` on a Supabase PostgREST builder (`TypeError` in JS). Fixed to look up existing refunds first, resolve `bookings.customer_id` as valid requester, and handle `{ error }` cleanly.
  2. `payment-create-order/index.ts` previously omitted `checkoutConfig` on `idempotency_key` retries and did not reject retries when `existingOrder.status === 'paid'` or `bookingRow.payment_status === 'paid'`. Fixed retry responses to always return full `checkoutConfig` and return HTTP `409` on already-paid orders/bookings.
  3. `0008_redteam_security_hardening.sql` now blocks `submit_worker_quote` (additional work) and `respond_to_quote` from mutating `bookings.total_paise` once `payment_status IN ('paid', 'partially_refunded', 'refunded')`.
  4. Added fixed `UTC+05:30` IST helpers (`getIstDateKey`, `parseIstDateKey`, `getIstOffsetDate`) in `src/domain/i18n.ts` and replaced UTC `.toISOString().slice(0, 10)` calls in `booking/create.tsx`, `booking/[id].tsx`, and `(worker)/index.tsx` (preventing off-by-one dates between 00:00 and 05:30 IST).
  5. Removed redundant mount/location `reload(false)` effect in `(customer)/index.tsx` (already triggered by `useAsyncResource`), guarded `booking/create.tsx` draft hydration with `draftHydratedRef` so saved progress isn't overwritten or re-applied on field change, and added modal timer cleanup / input reset in `booking/[id].tsx`.
- **Verification Result:** Covered by `tests/redteamRegression.test.ts` and `tests/validationAndLocation.test.ts`; `typecheck`, `lint`, `vitest` (`29/29`), `expo-doctor`, and Android export re-run cleanly after edits. Live Postgres/Edge/device execution remains **BLOCKED**.

---

## 4. Supply Chain Audit (`npm audit --omit=dev`)

- Reported **3 moderate** transitive advisories in `minimatch` (`@expo/fingerprint` -> `expo` SDK 58 dependency tree).
- Remediation suggested by npm (`npm audit fix --force`) would downgrade `expo` to SDK 52 (breaking change). Not applied; noted as upstream Expo CLI dependency advisory with no client-runtime impact (build-time fingerprinting only).

---

## 5. Verification & Acceptance Gates

| Acceptance Gate | Status | Evidence & Notes |
|---|---|---|
| TypeScript (`npm run typecheck`) | **PASSED** | `tsc --noEmit` exited `0` with 0 errors across all app/test files |
| ESLint (`npm run lint`) | **PASSED** | `expo lint` (ESLint 9 + React Compiler rules) exited `0` with 0 errors |
| Automated Tests (`npm test`) | **PASSED** | Vitest ran `6` test files (`29` tests): pricing, state machine, validation/location, workflows, security & red-team regression — all 29 passed |
| Expo Project Health (`npx expo-doctor`) | **PASSED** | `20/20` checks passed cleanly |
| Android Hermes Bundle (`expo export --platform android`) | **PASSED** | Bundled `2005` modules (`entry-*.hbc`, 6.2 MB) with React Compiler enabled |
| Android Native Prebuild (`expo prebuild --platform android`) | **PASSED** | Generated valid `android/` project (`com.workdo.app`, `RECORD_AUDIO` & `ACCESS_BACKGROUND_LOCATION` removed) |
| Live Supabase DB / RLS / Edge Function Execution | **BLOCKED** | Docker & Supabase `.env` project credentials unavailable in this workstation |
| Live SMS OTP & Razorpay Merchant Checkout | **BLOCKED** | External SMS OTP provider & Razorpay merchant credentials unconfigured (Sandbox test mode implemented & verified statically) |
| Physical/Emulator Android APK Build & Runtime UI Test | **BLOCKED** | Android SDK / `adb` / `eas` login unavailable locally (`eas.json` APK & AAB profiles configured) |

---

## 6. Production-Readiness Assessment

Workdo's codebase, database schema, RLS security model, booking state machine, integer-paise financial logic, Edge Functions, native UI/motion architecture, and Android APK/AAB build configuration are **structurally complete, security-hardened, and static/unit verified**.

Before opening public customer traffic, complete these **4 environment deployment steps** (currently `BLOCKED` locally):
1. Link & push `supabase/migrations/0001`–`0008` and deploy all 6 Edge Functions (`supabase db push && supabase functions deploy ...`).
2. Configure live Supabase SMS OTP provider, `.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_EAS_PROJECT_ID`), and server secrets (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
3. Run live integration & concurrency tests against a staging Supabase instance + Android emulator/device (`adb` / `eas build --platform android --profile preview`).
4. Obtain RBI-compliant Razorpay Route marketplace approval before enabling automated split `transfers` (standard Orders + Admin Finance `worker_settlements` remain active until approved).

