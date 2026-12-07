-- Workdo PostgreSQL Schema Migration 0001
-- Extensions, Enums, and Utility Functions

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Roles supported across the unified mobile application
CREATE TYPE public.user_role AS ENUM ('customer', 'worker', 'admin');

-- Worker KYC / profile verification states controlled strictly by backend admins
CREATE TYPE public.verification_status AS ENUM (
  'pending',
  'under_review',
  'approved',
  'rejected',
  'suspended'
);

-- Pricing strategy per service or category
CREATE TYPE public.pricing_type AS ENUM ('fixed', 'quotation');

-- Service request lifecycle prior to or paired with booking
CREATE TYPE public.service_request_status AS ENUM (
  'open',
  'quoted',
  'accepted',
  'expired',
  'cancelled',
  'declined'
);

-- Worker quotation lifecycle
CREATE TYPE public.quote_status AS ENUM (
  'pending',
  'accepted',
  'declined',
  'expired',
  'superseded',
  'additional_pending',
  'additional_approved',
  'additional_declined'
);

-- Backend-controlled booking state machine
CREATE TYPE public.booking_status AS ENUM (
  'REQUESTED',
  'QUOTE_RECEIVED',
  'CONFIRMED',
  'WORKER_EN_ROUTE',
  'ARRIVED',
  'IN_PROGRESS',
  'AWAITING_CUSTOMER_CONFIRMATION',
  'COMPLETED',
  'CANCELLED',
  'DISPUTED'
);

-- Payment status kept strictly independent from booking lifecycle status
CREATE TYPE public.payment_status AS ENUM (
  'unpaid',
  'order_created',
  'pending',
  'paid',
  'failed',
  'refund_pending',
  'partially_refunded',
  'refunded'
);

CREATE TYPE public.payment_mode AS ENUM ('sandbox', 'live');

CREATE TYPE public.settlement_status AS ENUM (
  'pending',
  'processing',
  'settled',
  'on_hold',
  'reversed'
);

CREATE TYPE public.refund_status AS ENUM (
  'requested',
  'processing',
  'processed',
  'failed'
);

CREATE TYPE public.dispute_status AS ENUM (
  'open',
  'under_review',
  'resolved_customer',
  'resolved_worker',
  'resolved_split',
  'closed'
);

CREATE TYPE public.notification_delivery_status AS ENUM (
  'queued',
  'sent',
  'delivered',
  'failed'
);

CREATE TYPE public.ticket_status AS ENUM (
  'open',
  'in_progress',
  'resolved',
  'closed'
);

-- Shared trigger helper to keep updated_at current
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Pure SQL Haversine distance in kilometers (no external extension dependency)
CREATE OR REPLACE FUNCTION public.calculate_distance_km(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lat1 IS NULL OR lng1 IS NULL OR lat2 IS NULL OR lng2 IS NULL THEN NULL
    ELSE (
      6371.0 * 2.0 * asin(
        sqrt(
          least(
            1.0,
            power(sin(radians(lat2 - lat1) / 2.0), 2) +
            cos(radians(lat1)) * cos(radians(lat2)) *
            power(sin(radians(lng2 - lng1) / 2.0), 2)
          )
        )
      )
    )
  END;
$$;

