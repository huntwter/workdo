import { z } from 'zod';

/**
 * Normalizes Indian mobile inputs (10-digit, 0-prefixed, 91-prefixed, or +91-prefixed)
 * into E.164 `+91XXXXXXXXXX`. Returns null if invalid.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  return null;
}

export function isValidIndianPinCode(pin: string): boolean {
  return /^[1-9]\d{5}$/.test(pin.trim());
}

export function isValidOtpCode(otp: string): boolean {
  return /^\d{4,6}$/.test(otp.trim());
}

export function maskIdentifier(value: string, visibleEnd = 4): string {
  const trimmed = value.trim();
  if (trimmed.length <= visibleEnd) return trimmed;
  return 'X'.repeat(trimmed.length - visibleEnd) + trimmed.slice(-visibleEnd);
}

export const addressInputSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(40),
  address_line1: z.string().trim().min(4, 'House / flat / street details required').max(200),
  address_line2: z.string().trim().max(150).optional().nullable(),
  landmark: z.string().trim().max(100).optional().nullable(),
  locality: z.string().trim().min(2, 'Area / locality is required').max(80),
  city: z.string().trim().min(2, 'City is required').max(60),
  state: z.string().trim().min(2, 'State is required').max(60),
  pin_code: z
    .string()
    .trim()
    .refine(isValidIndianPinCode, 'Enter a valid 6-digit Indian PIN code'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  is_default: z.boolean().optional(),
});

export const workerOnboardingSchema = z.object({
  display_name: z.string().trim().min(2, 'Full name is required').max(80),
  bio: z.string().trim().min(10, 'Add a brief description of your work (min 10 chars)').max(500),
  experience_years: z.number().int().min(0).max(70),
  skills: z.array(z.string().trim().min(1)).min(1, 'Select at least one skill'),
  languages: z.array(z.string().trim().min(1)).min(1, 'Select at least one language'),
  working_locality: z.string().trim().min(2, 'Working locality is required'),
  working_city: z.string().trim().min(2, 'Working city is required'),
  working_state: z.string().trim().min(2, 'Working state is required'),
  working_pin_code: z
    .string()
    .trim()
    .refine(isValidIndianPinCode, 'Enter a valid 6-digit Indian PIN code'),
  service_radius_km: z.number().int().min(1).max(100),
});

export const quoteInputSchema = z.object({
  labourPaise: z.number().int().min(0),
  visitFeePaise: z.number().int().min(0),
  materialsPaise: z.number().int().min(0),
  additionalPaise: z.number().int().min(0),
  notes: z.string().trim().max(400),
}).refine(
  (v) => v.labourPaise + v.visitFeePaise + v.materialsPaise + v.additionalPaise > 0,
  'Total quotation must be greater than ₹0'
);

export const disputeInputSchema = z.object({
  reasonCode: z.enum([
    'incomplete_work',
    'overcharged',
    'no_show',
    'quality_issue',
    'damage',
    'behaviour',
    'other',
  ]),
  description: z.string().trim().min(10, 'Please explain the issue (minimum 10 characters)').max(1000),
});

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(600),
});

export function createIdempotencyKey(prefix = 'wd'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

