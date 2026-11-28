import { describe, expect, it } from "vitest";
import { balanceFor, formatMoney } from "@/lib/fees";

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
    const b = balanceFor("e1", "c1", fees, [{ enrollment_id: "e1", fee_item_id: "t1", amount: 150 }]);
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
