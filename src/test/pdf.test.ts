// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { placesFor } from "@/lib/grades";
import { downloadBulletin, downloadReceipt } from "@/lib/pdf";

// Keeps the generated PDF in memory instead of downloading it.
const saved: { name?: string; text?: string } = {};
vi.mock("jspdf", async (importOriginal) => {
  const real = await importOriginal<typeof import("jspdf")>();
  class TestPDF extends real.jsPDF {
    constructor(...args: ConstructorParameters<typeof real.jsPDF>) {
      super(...args);
      (this as unknown as { save: (n: string) => void }).save = (name: string) => {
        saved.name = name;
        saved.text = this.output();
      };
    }
  }
  return { ...real, jsPDF: TestPDF };
});
const capture = () => saved;

const subjects = [
  { id: "math", name: "Mathématiques", max_points: 20 },
  { id: "fr", name: "Français", max_points: 20 },
];
const grades = [
  { enrollment_id: "a", subject_id: "math", period: "P1", score: 16 },
  { enrollment_id: "a", subject_id: "fr", period: "P1", score: 12 },
  { enrollment_id: "b", subject_id: "math", period: "P1", score: 18 },
  { enrollment_id: "b", subject_id: "fr", period: "P1", score: 15 },
];

describe("PDF", () => {
  it("bulletin : cours, totaux, pourcentage et place", async () => {
    const pdf = capture();
    await downloadBulletin({
      schoolName: "École d'essai KMG",
      yearLabel: "2026-2027",
      className: "6e A",
      studentName: "KABEYA Grace",
      enrollmentId: "a",
      subjects,
      grades,
      places: placesFor("a", ["a", "b"], subjects, grades),
    });
    expect(pdf.name).toBe("bulletin-KABEYA-Grace.pdf");
    expect(pdf.text).toMatch(/^%PDF/);
    for (const s of ["BULLETIN SCOLAIRE", "KABEYA Grace", "Math", "16/20", "28/40", "70 %", "2/2"])
      expect(pdf.text).toContain(s);
  });

  it("reçu : numéro, montant et reste", async () => {
    const pdf = capture();
    await downloadReceipt({
      schoolName: "École d'essai KMG",
      receiptNo: "REC-000002",
      date: "29/11/2026",
      studentName: "KABEYA Grace",
      className: "6e A",
      feeLabel: "Minerval — tranche 1",
      amount: 30,
      currency: "USD",
      method: "Mobile money",
      remaining: 20,
    });
    expect(pdf.name).toBe("recu-REC-000002.pdf");
    for (const s of ["REC-000002", "30 $", "20 $", "Mobile money"]) expect(pdf.text).toContain(s);
  });

  it("reçu en francs : « 25 000 FC » s'imprime avec une vraie espace", async () => {
    const pdf = capture();
    await downloadReceipt({
      schoolName: "École",
      receiptNo: "REC-000003",
      date: "29/11/2026",
      studentName: "KABEYA Grace",
      className: "6e A",
      feeLabel: "Fournitures — tranche 1",
      amount: 25000,
      currency: "CDF",
      method: "Espèces",
      remaining: 0,
    });
    expect(pdf.text).toContain("(25 000 FC)");
    expect(pdf.text).not.toContain("25/000");
  });
});
