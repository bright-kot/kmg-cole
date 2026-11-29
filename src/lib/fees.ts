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
  /** Set when the direction cancelled the payment: it no longer counts. */
  cancelled_at?: string | null;
}

/** Payments that still count (not cancelled). */
export function activePayments<T extends { cancelled_at?: string | null }>(payments: T[]): T[] {
  return payments.filter((p) => !p.cancelled_at);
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
export function balanceFor(
  enrollmentId: string,
  classId: string,
  fees: FeeItemLite[],
  payments: PaymentLite[],
) {
  const lines: FeeLine[] = fees
    .filter((f) => f.class_id === classId)
    .sort((a, b) => a.tranche - b.tranche || a.label.localeCompare(b.label))
    .map((fee) => {
      const paid = activePayments(payments)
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

export interface Debtor {
  enrollmentId: string;
  classId: string;
  totals: Totals;
}

/** Enrolments that still owe something, the largest debts first (dollars, then francs). */
export function debtors(
  enrollments: { id: string; class_id: string }[],
  fees: FeeItemLite[],
  payments: PaymentLite[],
): Debtor[] {
  return enrollments
    .map((e) => ({ e, b: balanceFor(e.id, e.class_id, fees, payments) }))
    .filter(({ b }) => b.hasDebt)
    .map(({ e, b }) => ({ enrollmentId: e.id, classId: e.class_id, totals: b.totals }))
    .sort(
      (a, b) =>
        b.totals.USD.remaining - a.totals.USD.remaining ||
        b.totals.CDF.remaining - a.totals.CDF.remaining,
    );
}

/** "50 $ · 20 000 FC" for what remains; empty when nothing is due. */
export function formatRemaining(totals: Totals) {
  return CURRENCIES.filter((c) => totals[c].remaining > 0)
    .map((c) => formatMoney(totals[c].remaining, c))
    .join(" · ");
}

/** Message of a payment reminder sent to the parents. */
export function reminderMessage(studentName: string, totals: Totals) {
  return `Rappel : il reste ${formatRemaining(totals)} à payer pour ${studentName}. Merci de passer à l'économat.`;
}

/** Reads an amount typed by the direction ("50", "12 500", "12,5"). */
export function parseAmount(input: string): number | null {
  const v = input.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n > 0 ? n : null;
}

export const PAYMENT_METHODS = ["Espèces", "Mobile money", "Banque"] as const;

export interface PaymentOpInput {
  id: string;
  schoolId: string;
  enrollmentId: string;
  feeItemId: string;
  amount: number;
  currency: string;
  method: string;
  note?: string;
  studentName: string;
  /** When the payment was received (kept even if it is sent later, offline). */
  at: number;
}

/**
 * Outbox operation for one payment. The id is made on the phone, so sending it twice never
 * records two payments; the receipt number is given by the server when it arrives.
 */
export function paymentOp(p: PaymentOpInput) {
  return {
    id: `payment:${p.id}`,
    table: "payments" as const,
    onConflict: "id",
    label: `Paiement de ${p.studentName}`,
    payload: {
      id: p.id,
      school_id: p.schoolId,
      enrollment_id: p.enrollmentId,
      fee_item_id: p.feeItemId,
      amount: p.amount,
      currency: p.currency,
      method: p.method,
      note: p.note?.trim() || null,
      paid_at: new Date(p.at).toISOString(),
    },
  };
}

export interface PaymentView extends PaymentLite {
  id: string;
  currency: string;
  paid_at: string;
  method: string;
  receipt_no: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  pending?: true;
}

/** Server payments plus the ones still waiting on this phone (no receipt number yet). */
export function withPendingPayments(
  payments: PaymentView[],
  pending: { table: string; payload: Record<string, unknown> }[],
): PaymentView[] {
  const known = new Set(payments.map((p) => p["id"]));
  const waiting = pending
    .filter((op) => op.table === "payments" && !known.has(String(op.payload["id"])))
    .map((op) => {
      const p = op.payload;
      return {
        id: String(p["id"]),
        enrollment_id: String(p["enrollment_id"]),
        fee_item_id: String(p["fee_item_id"]),
        amount: Number(p["amount"]),
        currency: String(p["currency"]),
        paid_at: String(p["paid_at"]),
        method: String(p["method"]),
        receipt_no: null,
        pending: true as const,
      };
    });
  return [...waiting, ...payments];
}

/** What remained on a fee right after a given payment (printed on its receipt). */
export function remainingAfter(
  payment: { fee_item_id: string; paid_at: string },
  payments: (PaymentLite & { paid_at: string })[],
  fee: { id: string; amount: number },
) {
  const paid = activePayments(payments)
    .filter((x) => x.fee_item_id === fee.id && x.paid_at <= payment.paid_at)
    .reduce((t, x) => t + Number(x.amount), 0);
  return Math.max(0, r2(Number(fee.amount) - paid));
}
