import { describe, expect, it } from 'vitest';
import {
  canTransitionBooking,
  getAllowedNextTransitions,
  isActiveBookingStatus,
  isCustomerAddressUnlocked,
  isTerminalBookingStatus,
} from '@/domain/bookingStateMachine';
import type { BookingStatus } from '@/types/database';

describe('Booking Engine State Machine', () => {
  it('allows full happy-path customer & worker lifecycle', () => {
    expect(canTransitionBooking('REQUESTED', 'QUOTE_RECEIVED', 'worker')).toBe(true);
    expect(canTransitionBooking('QUOTE_RECEIVED', 'CONFIRMED', 'customer')).toBe(true);
    expect(canTransitionBooking('CONFIRMED', 'WORKER_EN_ROUTE', 'worker')).toBe(true);
    expect(canTransitionBooking('WORKER_EN_ROUTE', 'ARRIVED', 'worker')).toBe(true);
    expect(canTransitionBooking('ARRIVED', 'IN_PROGRESS', 'worker')).toBe(true);
    expect(canTransitionBooking('IN_PROGRESS', 'AWAITING_CUSTOMER_CONFIRMATION', 'worker')).toBe(
      true
    );
    expect(canTransitionBooking('AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'customer')).toBe(
      true
    );
  });

  it('blocks invalid transitions and unauthorized role jumps', () => {
    // Worker cannot mark job completed without customer confirmation step
    expect(canTransitionBooking('IN_PROGRESS', 'COMPLETED', 'worker')).toBe(false);
    expect(canTransitionBooking('AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'worker')).toBe(
      false
    );

    // Customer cannot mark worker en route or arrived
    expect(canTransitionBooking('CONFIRMED', 'WORKER_EN_ROUTE', 'customer')).toBe(false);
    expect(canTransitionBooking('WORKER_EN_ROUTE', 'ARRIVED', 'customer')).toBe(false);

    // Cannot transition out of CANCELLED
    expect(canTransitionBooking('CANCELLED', 'CONFIRMED', 'admin')).toBe(false);

    // Only admin can resolve a DISPUTED booking
    expect(canTransitionBooking('DISPUTED', 'COMPLETED', 'customer')).toBe(false);
    expect(canTransitionBooking('DISPUTED', 'COMPLETED', 'worker')).toBe(false);
    expect(canTransitionBooking('DISPUTED', 'COMPLETED', 'admin')).toBe(true);
    expect(canTransitionBooking('DISPUTED', 'CANCELLED', 'admin')).toBe(true);
  });

  it('unlocks customer street address ONLY at CONFIRMED or subsequent states', () => {
    const lockedStates: BookingStatus[] = ['REQUESTED', 'QUOTE_RECEIVED', 'CANCELLED'];
    const unlockedStates: BookingStatus[] = [
      'CONFIRMED',
      'WORKER_EN_ROUTE',
      'ARRIVED',
      'IN_PROGRESS',
      'AWAITING_CUSTOMER_CONFIRMATION',
      'COMPLETED',
      'DISPUTED',
    ];

    for (const s of lockedStates) {
      expect(isCustomerAddressUnlocked(s)).toBe(false);
    }
    for (const s of unlockedStates) {
      expect(isCustomerAddressUnlocked(s)).toBe(true);
    }
  });

  it('identifies active vs terminal statuses accurately', () => {
    expect(isActiveBookingStatus('IN_PROGRESS')).toBe(true);
    expect(isActiveBookingStatus('COMPLETED')).toBe(false);
    expect(isTerminalBookingStatus('COMPLETED')).toBe(true);
    expect(isTerminalBookingStatus('CANCELLED')).toBe(true);
    expect(isTerminalBookingStatus('DISPUTED')).toBe(false);
    expect(getAllowedNextTransitions('CANCELLED', 'admin')).toHaveLength(0);
  });
});

