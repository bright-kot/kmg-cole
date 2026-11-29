import { describe, expect, it } from "vitest";
import {
  activePayments,
  balanceFor,
  debtors,
  formatMoney,
  formatRemaining,
  parseAmount,
  paymentOp,
  reminderMessage,
  withPendingPayments,
  remainingAfter,
} from "@/lib/fees";

const fees = [
  { id: "t1", class_id: "c1", label: "Minerval", tranche: 1, amount: 100, currency: "USD" },
  { id: "t2", class_id: "c1", label: "Minerval", tranche: 2, amount: 100, currency: "USD" },
  { id: "f1", class_id: "c1", label: "Fournitures", tranche: 1, amount: 50000, currency: "CDF" },
  { id: "x", class_id: "c2", label: "Autre classe", tranche: 1, amount: 999, currency: "USD" },
];

describe("balanceFor", () => {
  it("keeps CDF and USD separate and ignores other classes", () => {
    const b = balanceFor("e1", "c1", fees, [
      { enrollment_id: "e1", fee_item_id: "t1", amount: 100 },
      { enrollment_id: "e1", fee_item_id: "f1", amount: 20000 },
      { enrollment_id: "e2", fee_item_id: "t2", amount: 100 },
    ]);
    expect(b.totals.USD).toEqual({ due: 200, paid: 100, remaining: 100 });
    expect(b.totals.CDF).toEqual({ due: 50000, paid: 20000, remaining: 30000 });
    expect(b.hasDebt).toBe(true);
  });
  it("does not let an overpaid tranche cover another one", () => {
    const b = balanceFor("e1", "c1", fees, [
      { enrollment_id: "e1", fee_item_id: "t1", amount: 150 },
    ]);
    expect(b.totals.USD.remaining).toBe(100);
  });
  it("reports no debt when everything is paid", () => {
    const b = balanceFor("e1", "c1", fees, [
      { enrollment_id: "e1", fee_item_id: "t1", amount: 100 },
      { enrollment_id: "e1", fee_item_id: "t2", amount: 100 },
      { enrollment_id: "e1", fee_item_id: "f1", amount: 50000 },
    ]);
    expect(b.hasDebt).toBe(false);
  });
});

describe("formatMoney", () => {
  it("labels francs and dollars", () => {
    expect(formatMoney(100, "USD")).toContain("$");
    expect(formatMoney(5000, "CDF")).toContain("FC");
  });
});

describe("paiements annulés, impayés et rappels", () => {
  const pays = [
    { enrollment_id: "e1", fee_item_id: "t1", amount: 100, cancelled_at: "2026-11-29T10:00:00Z" },
    { enrollment_id: "e1", fee_item_id: "t2", amount: 100, cancelled_at: null },
    { enrollment_id: "e2", fee_item_id: "t1", amount: 100 },
    { enrollment_id: "e2", fee_item_id: "t2", amount: 100 },
    { enrollment_id: "e2", fee_item_id: "f1", amount: 50000 },
  ];
  it("ne compte pas un paiement annulé", () => {
    expect(activePayments(pays)).toHaveLength(4);
    expect(balanceFor("e1", "c1", fees, pays).totals.USD.remaining).toBe(100);
  });
  it("liste les élèves qui doivent encore, les plus grosses dettes d'abord", () => {
    const list = debtors(
      [
        { id: "e1", class_id: "c1" },
        { id: "e2", class_id: "c1" },
        { id: "e3", class_id: "c1" },
      ],
      fees,
      pays,
    );
    expect(list.map((d) => d.enrollmentId)).toEqual(["e3", "e1"]);
    expect(list[0]!.totals.USD.remaining).toBe(200);
  });
  it("écrit le montant restant dans le rappel", () => {
    const t = balanceFor("e1", "c1", fees, pays).totals;
    expect(formatRemaining(t)).toMatch(/^50.000 FC · 100 \$$/);
    expect(reminderMessage("KABEYA Grâce", t)).toMatch(
      /^Rappel : il reste 50.000 FC · 100 \$ à payer pour KABEYA Grâce\./,
    );
  });
  it("lit un montant tapé", () => {
    expect(parseAmount("50")).toBe(50);
    expect(parseAmount("12 500")).toBe(12500);
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-3")).toBeNull();
  });
});

describe("paiement hors connexion", () => {
  const input = {
    id: "11111111-1111-4111-8111-111111111111",
    schoolId: "s",
    enrollmentId: "e1",
    feeItemId: "t1",
    amount: 40,
    currency: "USD",
    method: "Espèces",
    note: "  ",
    studentName: "KABEYA Grâce",
    at: Date.UTC(2026, 10, 29, 8),
  };
  it("garde l'id du téléphone (jamais deux paiements) et l'heure de réception", () => {
    const op = paymentOp(input);
    expect(op.id).toBe(`payment:${input.id}`);
    expect(op.onConflict).toBe("id");
    expect(op.payload).toMatchObject({
      id: input.id,
      amount: 40,
      note: null,
      paid_at: "2026-11-29T08:00:00.000Z",
    });
  });
  it("montre les paiements en attente, sans doublon une fois envoyés, et les compte dans le solde", () => {
    const op = paymentOp(input);
    const waiting = withPendingPayments([], [op]);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ pending: true, receipt_no: null });
    expect(balanceFor("e1", "c1", fees, waiting).totals.USD.remaining).toBe(160);
    const { pending: _p, ...rest } = waiting[0]!;
    const sent = { ...rest, receipt_no: "REC-000001" };
    expect(withPendingPayments([sent], [op])).toHaveLength(1);
  });
});

describe("remainingAfter", () => {
  it("donne le reste juste après ce paiement, sans compter les annulés ni les suivants", () => {
    const fee = { id: "t1", amount: 100 };
    const list = [
      { enrollment_id: "e1", fee_item_id: "t1", amount: 30, paid_at: "2026-10-01T08:00:00Z" },
      {
        enrollment_id: "e1",
        fee_item_id: "t1",
        amount: 20,
        paid_at: "2026-10-02T08:00:00Z",
        cancelled_at: "2026-10-02T09:00:00Z",
      },
      { enrollment_id: "e1", fee_item_id: "t1", amount: 40, paid_at: "2026-10-03T08:00:00Z" },
    ];
    expect(remainingAfter(list[0]!, list, fee)).toBe(70);
    expect(remainingAfter(list[2]!, list, fee)).toBe(30);
  });
});
