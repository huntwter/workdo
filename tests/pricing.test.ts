import { describe, expect, it } from 'vitest';
import {
  bpsToPercentLabel,
  computeFeeBreakdown,
  computeQuoteTotalPaise,
  formatInrFromPaise,
  rupeesToPaise,
} from '@/domain/pricing';

describe('Pricing & Commission Engine (Integer Paise)', () => {
  it('computes exact Workdo 8% commission example: ₹1,000 -> ₹80 fee -> ₹920 worker net', () => {
    const subtotalPaise = rupeesToPaise(1000); // 100000 paise
    const result = computeFeeBreakdown({ subtotalPaise, commissionBps: 800 });

    expect(result.subtotalPaise).toBe(100000);
    expect(result.commissionRateBps).toBe(800);
    expect(result.commissionPaise).toBe(8000); // ₹80
    expect(result.workerNetPaise).toBe(92000); // ₹920
    expect(result.totalPaise).toBe(100000);
    expect(formatInrFromPaise(result.totalPaise)).toBe('₹1,000');
    expect(formatInrFromPaise(result.commissionPaise)).toBe('₹80');
    expect(formatInrFromPaise(result.workerNetPaise)).toBe('₹920');
  });

  it('supports configurable commission rates, payment charges, and taxes', () => {
    const res = computeFeeBreakdown({
      subtotalPaise: 250000, // ₹2,500
      commissionBps: 1200, // 12% = ₹300
      paymentFeeBps: 200, // 2% = ₹50
      taxBps: 1800, // 18% GST on commission (₹300 * 18% = ₹54)
    });

    expect(res.commissionPaise).toBe(30000);
    expect(res.paymentFeePaise).toBe(5000);
    expect(res.taxPaise).toBe(5400);
    expect(res.workerNetPaise).toBe(250000 - 30000 - 5000 - 5400);
  });

  it('enforces minimum commission floor without exceeding subtotal', () => {
    const lowJob = computeFeeBreakdown({
      subtotalPaise: 5000, // ₹50
      commissionBps: 800,
      minCommissionPaise: 2000, // ₹20 min
    });
    expect(lowJob.commissionPaise).toBe(2000);
    expect(lowJob.workerNetPaise).toBe(3000);

    const tinyJob = computeFeeBreakdown({
      subtotalPaise: 1000, // ₹10
      commissionBps: 800,
      minCommissionPaise: 2500, // capped at ₹10 subtotal
    });
    expect(tinyJob.commissionPaise).toBe(1000);
    expect(tinyJob.workerNetPaise).toBe(0);
  });

  it('computes itemized quotation totals safely', () => {
    const total = computeQuoteTotalPaise({
      visitFeePaise: 14900,
      labourPaise: 45000,
      materialsPaise: 12500,
      additionalPaise: 0,
    });
    expect(total).toBe(72400);
    expect(formatInrFromPaise(total)).toBe('₹724');
  });

  it('rejects negative or non-integer quote amounts', () => {
    expect(() =>
      computeQuoteTotalPaise({
        visitFeePaise: -100,
        labourPaise: 2000,
        materialsPaise: 0,
        additionalPaise: 0,
      })
    ).toThrow();

    expect(() =>
      computeQuoteTotalPaise({
        visitFeePaise: 10.5,
        labourPaise: 2000,
        materialsPaise: 0,
        additionalPaise: 0,
      })
    ).toThrow();
  });

  it('formats basis points cleanly', () => {
    expect(bpsToPercentLabel(800)).toBe('8%');
    expect(bpsToPercentLabel(850)).toBe('8.50%');
  });
});

