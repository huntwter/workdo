# Workdo — Find a Worker. Get the Work Done.

**Workdo** is a native Android & iOS mobile marketplace application built with **React Native, Expo SDK 58, TypeScript, Expo Router, and Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions)** connecting Indian customers with verified local service professionals (plumbers, electricians, AC technicians, painters, carpenters, cleaners, appliance technicians, mechanics, and pest control specialists).

---

## Core Architecture

- **Unified Role-Aware Mobile App**:
  - **Customer Interface** (`src/app/(customer)/`): Home, Explore, Bookings, Profile, multi-step booking flow with persistent drafts, real-time chat, quotations, completion OTP confirmation, UPI/card/sandbox checkout, reviews, and disputes.
  - **Worker Interface** (`src/app/(worker)/`): Home with online/offline toggle, Incoming Requests (fixed-price acceptance + itemized quote builder), Active Jobs, Earnings & Settlements ledger in integer paise, and Profile/Availability/Private KYC document management.
  - **Admin Mobile Console** (`src/app/(admin)/`): Protected by backend `user_roles` (`admin`), providing Overview metrics, User management, Worker KYC verification (via short-lived signed Storage URLs), Booking & Dispute resolution, Finance/Settlements/Commission rate configuration, Category & City management, Ledger reconciliation, and immutable Audit Logs.

- **Security & Privacy**:
  - Row Level Security (RLS) enabled across all 25+ PostgreSQL tables (`supabase/migrations/0004_rls_policies.sql`).
  - No `SUPABASE_SERVICE_ROLE_KEY` or Razorpay secret ever ships in client code.
  - Worker residential street addresses are never collected or exposed publicly (`roundApproxCoordinates` rounds public hub coordinates to ~1.1 km).
  - Full customer street addresses remain isolated in `service_request_private_addresses` and `booking_private_details` and unlock for the assigned worker **only after** booking confirmation (`CONFIRMED`).
  - Concurrency-safe booking acceptance using `FOR UPDATE` row locks and partial unique index `idx_bookings_one_active_per_request` prevents double acceptance by competing workers.
  - Normal users cannot elevate themselves to `admin` (`auth-account-action` rejects `admin` switching and `user_roles` blocks client mutations).

---

## Project Structure

```text
Workdo/
├── app.json                       # Expo native configuration (com.workdo.app, permissions, splash, icon)
├── eas.json                       # EAS Build profiles (APK preview & Play Store AAB production)
├── .env.example                   # Environment variable template
├── assets/images/                 # Generated Workdo brand icons, adaptive icons & splash icon
├── src/
│   ├── app/
│   │   ├── _layout.tsx            # Root providers & role-based navigation guard
│   │   ├── (auth)/                # Phone OTP & password login + profile setup
│   │   ├── (customer)/            # Customer tabs (Home, Explore, Bookings, Profile)
│   │   ├── (worker)/              # Worker tabs (Home, Requests, Jobs, Earnings, Profile)
│   │   ├── (admin)/               # Admin tabs (Overview, Users, Workers, Bookings, Finance, Settings)
│   │   ├── booking/               # Multi-step Booking Wizard, Booking Details & Live Chat
│   │   ├── worker/[id].tsx        # Public Worker Profile & Genuine Reviews
│   │   ├── worker-onboarding.tsx  # Worker registration & KYC upload
│   │   ├── addresses.tsx          # Saved Indian addresses
│   │   ├── payments.tsx           # Customer payment transaction history
│   │   ├── notifications.tsx      # DB-backed notifications center
│   │   └── support.tsx            # Support tickets
│   ├── components/                # Reusable UI & Domain components (Reanimated + memoized)
│   ├── domain/                    # Pure TypeScript pricing (paise), state machine, validation, location, i18n
│   ├── hooks/                     # Reusable async resource hook
│   ├── lib/                       # Supabase client with SecureStore + AsyncStorage adapter
│   ├── providers/                 # AuthProvider, LocationProvider, PreferencesProvider, ToastProvider
│   ├── services/                  # Typed Supabase RPC, Storage, Realtime & Edge Function clients
│   └── theme/                     # Design tokens (Colors, Typography, Elevation, MotionTokens)
├── supabase/
│   ├── config.toml                # Supabase local & Edge Function JWT config
│   ├── migrations/                # SQL migrations 0001 through 0008
│   ├── seed.sql                   # Development seed data (local/staging only)
│   └── functions/                 # Edge Functions (auth, payment order/verify/webhook, notifications, admin)
└── tests/                         # Vitest automated unit, workflow & security invariant suites
```

---

## Setup & Local Development

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set your Supabase project values:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
EXPO_PUBLIC_EAS_PROJECT_ID=your-eas-project-id
```

### 3. Apply Database Migrations & Seed Data (Supabase CLI)

```bash
supabase link --project-ref your-project-ref
supabase db push
```

For **local Supabase development** (includes sample dev customer, approved/pending workers, and admin account in `supabase/seed.sql`):

```bash
supabase start
supabase db reset
```

### 4. Deploy Edge Functions & Configure Secrets

```bash
supabase functions deploy auth-account-action
supabase functions deploy payment-create-order
supabase functions deploy payment-verify
supabase functions deploy payment-webhook --no-verify-jwt
supabase functions deploy send-notification
supabase functions deploy admin-actions
```

Set server-side secrets in Supabase:

```bash
supabase secrets set \
  RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx \
  RAZORPAY_KEY_SECRET=your_secret \
  RAZORPAY_WEBHOOK_SECRET=your_webhook_secret \
  ALLOW_SANDBOX_PAYMENTS=true
```

---

## Indian Payment Integration & Razorpay Notes

- **Orders & Verification**: `payment-create-order` computes payable amounts strictly from PostgreSQL (`bookings.total_paise`) and creates a Razorpay Order when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured. `payment-verify` checks the HMAC-SHA256 signature (`order_id|payment_id`) and cross-verifies payment capture status with Razorpay Payments API before updating `payment_transactions` and `worker_settlements`.
- **Webhooks**: `payment-webhook` reads the raw HTTP body before JSON parsing, verifies `X-Razorpay-Signature` with constant-time comparison, and guarantees idempotency via `payment_webhook_events` (`X-Razorpay-Event-Id`).
- **Marketplace Split Settlements (Razorpay Route)**: Under RBI Payment Aggregator rules, automated marketplace split settlements via Razorpay Route (`transfers`) require merchant compliance approval and KYC activation of vendor Linked Accounts (`acc_...`). Until approved and explicitly enabled, Workdo processes standard Razorpay Orders and tracks worker payouts in `worker_settlements` for manual/bank settlement via the Admin Finance Console.
- **Unconfigured Live Credentials**: When `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are unset, checkout operates explicitly in **Sandbox Test Mode** (`mode = 'sandbox'`), transparently labelling test verification in the UI and supporting both simulated success and simulated failure flows without pretending live gateway settlement occurred.

---

## Running Verification Checks

```bash
npm run typecheck
npm run lint
npm test
```

---

## Building Installable Android APK & Play Store AAB

Workdo is configured for Android (`com.workdo.app`) and iOS (`com.workdo.app`) in `app.json` and `eas.json`.

### Option A: Expo EAS Cloud Build (Recommended when local Android SDK is not installed)

1. Install EAS CLI and log in:
   ```bash
   npm install -g eas-cli
   eas login
   eas init
   ```
2. Build an **installable Android APK** (`preview` profile in `eas.json`):
   ```bash
   eas build --platform android --profile preview
   ```
3. Build a **Google Play AAB** (`production` profile in `eas.json`):
   ```bash
   eas build --platform android --profile production
   ```

### Option B: Local Android Build (Requires Android SDK & JDK 17+)

1. Generate native Android project:
   ```bash
   npx expo prebuild --platform android
   ```
2. Build release APK or AAB via Gradle:
   ```bash
   cd android
   ./gradlew assembleRelease   # Output: android/app/build/outputs/apk/release/app-release.apk
   ./gradlew bundleRelease     # Output: android/app/build/outputs/bundle/release/app-release.aab
   ```

*(Note: Never claim Google Play Store publication without signing keys, Play Console developer account verification, and completed release review.)*

---

## Team

- Yash Ojha, Satendra, Jatin, Rohit
