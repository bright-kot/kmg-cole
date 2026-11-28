// Pure fee computations. CDF and USD are kept apart and never converted.
export type Currency = "CDF" | "USD";
export const CURRENCIES: Currency[] = ["CDF", "USD"];

export interface FeeItemLite {
  id: string;
  class_id: string;
  label: string;
  tranche: number;
  amount: number;
  currency: string;
}
export interface PaymentLite {
  enrollment_id: string;
  fee_item_id: string;
  amount: number;
}

export interface FeeLine {
  fee: FeeItemLite;
  paid: number;
  remaining: number;
}
export type Totals = Record<Currency, { due: number; paid: number; remaining: number }>;

export function emptyTotals(): Totals {
  return { CDF: { due: 0, paid: 0, remaining: 0 }, USD: { due: 0, paid: 0, remaining: 0 } };
}

/** Balance of one enrollment against the fees of its class. Overpayment on an item never offsets another item. */
export function balanceFor(enrollmentId: string, classId: string, fees: FeeItemLite[], payments: PaymentLite[]) {
  const lines: FeeLine[] = fees
    .filter((f) => f.class_id === classId)
    .sort((a, b) => a.tranche - b.tranche || a.label.localeCompare(b.label))
    .map((fee) => {
      const paid = payments
        .filter((p) => p.enrollment_id === enrollmentId && p.fee_item_id === fee.id)
        .reduce((s, p) => s + Number(p.amount), 0);
      return { fee, paid: r2(paid), remaining: r2(Math.max(0, Number(fee.amount) - paid)) };
    });
  const totals = emptyTotals();
  for (const l of lines) {
    const c = (l.fee.currency === "USD" ? "USD" : "CDF") as Currency;
    totals[c].due = r2(totals[c].due + Number(l.fee.amount));
    totals[c].paid = r2(totals[c].paid + Math.min(l.paid, Number(l.fee.amount)));
    totals[c].remaining = r2(totals[c].remaining + l.remaining);
  }
  return { lines, totals, hasDebt: totals.CDF.remaining > 0 || totals.USD.remaining > 0 };
}

export function formatMoney(amount: number, currency: string) {
  const n = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Number(amount));
  return currency === "USD" ? `${n} $` : `${n} FC`;
}

function r2(n: number) {
  return Math.round(n * 100) / 100;
}
