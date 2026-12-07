/**
 * Integer-paise financial arithmetic & INR formatting for Workdo.
 * 1 INR = 100 paise. Commission rates are represented in basis points (100 bps = 1%).
 */

export interface FeeBreakdownInput {
  subtotalPaise: number;
  commissionBps?: number;
  paymentFeeBps?: number;
  taxBps?: number;
  minCommissionPaise?: number;
}

export interface FeeBreakdownResult {
  subtotalPaise: number;
  commissionRateBps: number;
  commissionPaise: number;
  paymentFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  workerNetPaise: number;
}

export interface QuoteLineItems {
  labourPaise: number;
  visitFeePaise: number;
  materialsPaise: number;
  additionalPaise: number;
}

export function computeQuoteTotalPaise(items: QuoteLineItems): number {
  const parts = [
    items.labourPaise,
    items.visitFeePaise,
    items.materialsPaise,
    items.additionalPaise,
  ];
  for (const p of parts) {
    if (!Number.isInteger(p) || p < 0) {
      throw new Error('All monetary line items must be non-negative integer paise');
    }
  }
  return parts.reduce((acc, val) => acc + val, 0);
}

export function computeFeeBreakdown(input: FeeBreakdownInput): FeeBreakdownResult {
  const subtotalPaise = Math.round(input.subtotalPaise);
  if (!Number.isInteger(subtotalPaise) || subtotalPaise < 0) {
    throw new Error('subtotalPaise must be a non-negative integer');
  }

  const commissionRateBps = input.commissionBps ?? 800; // Default 8%
  const paymentFeeBps = input.paymentFeeBps ?? 0;
  const taxBps = input.taxBps ?? 0;
  const minCommissionPaise = input.minCommissionPaise ?? 0;

  if (commissionRateBps < 0 || commissionRateBps > 5000) {
    throw new Error('commissionBps must be between 0 and 5000');
  }

  const rawComm = Math.floor((subtotalPaise * commissionRateBps + 5000) / 10000);
  const commissionPaise = Math.min(
    subtotalPaise,
    Math.max(minCommissionPaise, rawComm)
  );
  const paymentFeePaise = Math.floor((subtotalPaise * paymentFeeBps + 5000) / 10000);
  const taxPaise = Math.floor((commissionPaise * taxBps + 5000) / 10000);
  const workerNetPaise = Math.max(
    0,
    subtotalPaise - commissionPaise - paymentFeePaise - taxPaise
  );

  return {
    subtotalPaise,
    commissionRateBps,
    commissionPaise,
    paymentFeePaise,
    taxPaise,
    totalPaise: subtotalPaise,
    workerNetPaise,
  };
}

export function rupeesToPaise(rupeesInput: string | number): number {
  const num = typeof rupeesInput === 'string' ? Number(rupeesInput.trim()) : rupeesInput;
  if (!Number.isFinite(num) || num < 0) {
    throw new Error('Invalid rupee amount');
  }
  return Math.round(num * 100);
}

export function formatInrFromPaise(paise: number, showDecimals = false): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;
  const hasPaise = safePaise % 100 !== 0;

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals || hasPaise ? 2 : 0,
    maximumFractionDigits: showDecimals || hasPaise ? 2 : 0,
  }).format(rupees);
}

export function bpsToPercentLabel(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

