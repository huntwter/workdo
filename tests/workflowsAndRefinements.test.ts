import { describe, expect, it } from 'vitest';
import {
  BOOKING_TRANSITIONS,
  canTransitionBooking,
  getAllowedNextTransitions,
  isCustomerAddressUnlocked,
} from '@/domain/bookingStateMachine';
import { computeFeeBreakdown, computeQuoteTotalPaise } from '@/domain/pricing';
import { createIdempotencyKey } from '@/domain/validation';

describe('End-to-End Customer, Worker & Admin Workflows', () => {
  it('completes Customer quotation workflow: Request -> Quote -> Accept -> Progress -> Confirm -> Pay -> Review', () => {
    // 1. Customer starts request with idempotency key
    const reqKey = createIdempotencyKey('req');
    expect(reqKey.startsWith('req_')).toBe(true);

    // 2. Worker submits itemized quotation
    const quoteTotalPaise = computeQuoteTotalPaise({
      visitFeePaise: 14900,
      labourPaise: 65100,
      materialsPaise: 20000,
      additionalPaise: 0,
    });
    expect(quoteTotalPaise).toBe(100000); // ₹1,000

    // 3. Before confirmation, customer street address must remain locked
    expect(isCustomerAddressUnlocked('REQUESTED')).toBe(false);
    expect(isCustomerAddressUnlocked('QUOTE_RECEIVED')).toBe(false);

    // 4. Customer accepts quote -> transitions to CONFIRMED
    expect(canTransitionBooking('QUOTE_RECEIVED', 'CONFIRMED', 'customer')).toBe(true);
    expect(isCustomerAddressUnlocked('CONFIRMED')).toBe(true);

    // 5. Worker progresses job step by step
    expect(canTransitionBooking('CONFIRMED', 'WORKER_EN_ROUTE', 'worker')).toBe(true);
    expect(canTransitionBooking('WORKER_EN_ROUTE', 'ARRIVED', 'worker')).toBe(true);
    expect(canTransitionBooking('ARRIVED', 'IN_PROGRESS', 'worker')).toBe(true);
    expect(canTransitionBooking('IN_PROGRESS', 'AWAITING_CUSTOMER_CONFIRMATION', 'worker')).toBe(
      true
    );

    // 6. Customer confirms completion
    expect(canTransitionBooking('AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'customer')).toBe(
      true
    );

    // 7. Server computes commission & worker settlement at 8%
    const settlement = computeFeeBreakdown({
      subtotalPaise: quoteTotalPaise,
      commissionBps: 800,
    });
    expect(settlement.commissionPaise).toBe(8000); // ₹80
    expect(settlement.workerNetPaise).toBe(92000); // ₹920
  });

  it('handles disputed completion and admin resolution workflow', () => {
    expect(canTransitionBooking('AWAITING_CUSTOMER_CONFIRMATION', 'DISPUTED', 'customer')).toBe(
      true
    );
    // Customer and worker cannot self-resolve disputes
    expect(getAllowedNextTransitions('DISPUTED', 'customer')).toHaveLength(0);
    expect(getAllowedNextTransitions('DISPUTED', 'worker')).toHaveLength(0);

    // Admin can resolve dispute to COMPLETED or CANCELLED
    const adminActions = getAllowedNextTransitions('DISPUTED', 'admin').map((r) => r.next);
    expect(adminActions).toContain('COMPLETED');
    expect(adminActions).toContain('CANCELLED');
  });

  it('prevents cancelling an already completed or cancelled job', () => {
    expect(canTransitionBooking('COMPLETED', 'CANCELLED', 'customer')).toBe(false);
    expect(canTransitionBooking('COMPLETED', 'CANCELLED', 'worker')).toBe(false);
    expect(BOOKING_TRANSITIONS.CANCELLED).toHaveLength(0);
  });

  it('generates distinct idempotency keys across repeated submissions', () => {
    const keys = new Set(Array.from({ length: 25 }, () => createIdempotencyKey('pay')));
    expect(keys.size).toBe(25);
  });
});

