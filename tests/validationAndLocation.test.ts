import { describe, expect, it } from 'vitest';
import {
  formatIstDate,
  getIstDateKey,
  getIstOffsetDate,
  parseIstDateKey,
  t,
} from '@/domain/i18n';
import {
  calculateDistanceKm,
  formatDistanceLabel,
  isWithinServiceRadius,
  roundApproxCoordinates,
} from '@/domain/location';
import {
  addressInputSchema,
  disputeInputSchema,
  isValidIndianPinCode,
  maskIdentifier,
  normalizeIndianPhone,
  quoteInputSchema,
  reviewInputSchema,
  workerOnboardingSchema,
} from '@/domain/validation';

describe('India-first Validation & Location Matching', () => {
  it('normalizes valid Indian mobile numbers and rejects invalid ones', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('91 98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+919876543210')).toBe('+919876543210');

    expect(normalizeIndianPhone('1234567890')).toBeNull(); // Does not start with 6-9
    expect(normalizeIndianPhone('987654321')).toBeNull(); // 9 digits
    expect(normalizeIndianPhone('+14155552671')).toBeNull(); // Non-IN prefix
  });

  it('validates 6-digit Indian PIN codes and masks KYC IDs', () => {
    expect(isValidIndianPinCode('560038')).toBe(true);
    expect(isValidIndianPinCode('110001')).toBe(true);
    expect(isValidIndianPinCode('056038')).toBe(false);
    expect(isValidIndianPinCode('56003')).toBe(false);
    expect(isValidIndianPinCode('56003A')).toBe(false);

    expect(maskIdentifier('123456789012')).toBe('XXXXXXXX9012');
  });

  it('validates address, worker onboarding, quote, dispute, and review schemas', () => {
    expect(
      addressInputSchema.safeParse({
        label: 'Home',
        address_line1: 'Flat 304, Palm Residency, 12th Main',
        locality: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        pin_code: '560038',
      }).success
    ).toBe(true);

    expect(
      workerOnboardingSchema.safeParse({
        display_name: 'Rajesh Kumar',
        bio: 'Experienced residential plumber for leak and motor repairs.',
        experience_years: 7,
        skills: ['Plumbing', 'Leak Fix'],
        languages: ['English', 'Hindi'],
        working_locality: 'Indiranagar',
        working_city: 'Bengaluru',
        working_state: 'Karnataka',
        working_pin_code: '560038',
        service_radius_km: 12,
      }).success
    ).toBe(true);

    expect(
      quoteInputSchema.safeParse({
        labourPaise: 0,
        visitFeePaise: 0,
        materialsPaise: 0,
        additionalPaise: 0,
        notes: 'Zero quote should fail',
      }).success
    ).toBe(false);

    expect(
      disputeInputSchema.safeParse({
        reasonCode: 'incomplete_work',
        description: 'Tap is still leaking after replacement.',
      }).success
    ).toBe(true);

    expect(reviewInputSchema.safeParse({ rating: 6, comment: 'Too high' }).success).toBe(false);
  });

  it('calculates Haversine distances, enforces service radius, and rounds worker coordinates', () => {
    const indiranagar = { latitude: 12.9784, longitude: 77.6408 };
    const koramangala = { latitude: 12.9352, longitude: 77.6245 };
    const mumbai = { latitude: 19.076, longitude: 72.8777 };

    const distBlr = calculateDistanceKm(indiranagar, koramangala);
    expect(distBlr).toBeGreaterThan(4);
    expect(distBlr).toBeLessThan(7);

    expect(isWithinServiceRadius(indiranagar, koramangala, 10)).toBe(true);
    expect(isWithinServiceRadius(indiranagar, mumbai, 25)).toBe(false);
    // Manual address fallback without GPS remains eligible
    expect(isWithinServiceRadius(indiranagar, null, 10)).toBe(true);

    const approx = roundApproxCoordinates({ latitude: 12.9784123, longitude: 77.640899 });
    expect(approx).toEqual({ latitude: 12.98, longitude: 77.64 });
    expect(formatDistanceLabel(0.45)).toBe('450 m away');
  });

  it('supports English and Hindi localization and IST formatting', () => {
    expect(t('appName', 'en')).toBe('Workdo');
    expect(t('customerHomeHeading', 'hi')).toContain('प्रोफेशनल');
    expect(formatIstDate('2026-12-07T10:00:00Z')).toContain('2026');
    expect(formatIstDate('2026-12-08')).toContain('08');
  });

  it('computes exact Asia/Kolkata IST calendar date keys across midnight UTC boundaries', () => {
    expect(getIstDateKey('2026-12-07T18:29:59Z')).toBe('2026-12-07');
    expect(getIstDateKey('2026-12-07T18:30:00Z')).toBe('2026-12-08');
    expect(getIstDateKey('2026-12-07T20:15:00Z')).toBe('2026-12-08');
    const dec31 = parseIstDateKey('2026-12-31');
    expect(dec31).not.toBeNull();
    expect(getIstDateKey(dec31!)).toBe('2026-12-31');
    expect(getIstDateKey(getIstOffsetDate(1, dec31!))).toBe('2027-01-01');
  });
});

