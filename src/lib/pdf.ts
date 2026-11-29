// PDF exports (browser only: jspdf is imported lazily inside each function).
import { formatMoney } from "./fees";
import { PERIODS, subjectScore, computeTotals, type GradeLite, type Scope } from "./grades";

/**
 * The PDF fonts only know Latin-1: French number formatting uses a narrow no-break space
 * (25 000 FC) that jsPDF would print as "25/000". Use plain spaces.
 */
export function pdfSafe(text: string) {
  return text.replace(/[\u202f\u00a0\u2009]/g, " ");
}
const money = (amount: number, currency: string) => pdfSafe(formatMoney(amount, currency));

export interface ReceiptData {
  schoolName: string;
  receiptNo: string;
  date: string;
  studentName: string;
  className: string;
  feeLabel: string;
  amount: number;
  currency: string;
  method: string;
  remaining: number;
}

export async function downloadReceipt(d: ReceiptData) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(d.schoolName, 14, 18);
  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text("REÇU DE PAIEMENT", 14, 26);
  doc.text(`N° ${d.receiptNo}`, 134, 26, { align: "right" });
  doc.line(14, 30, 134, 30);
  const rows: [string, string][] = [
    ["Date", d.date],
    ["Élève", d.studentName],
    ["Classe", d.className],
    ["Frais", d.feeLabel],
    ["Montant payé", money(d.amount, d.currency)],
    ["Mode", d.method],
    ["Reste sur ces frais", money(d.remaining, d.currency)],
  ];
  let y = 40;
  for (const [k, v] of rows) {
    doc.setFont("helvetica", "bold");
    doc.text(`${k} :`, 14, y);
    doc.setFont("helvetica", "normal");
    doc.text(v, 60, y);
    y += 9;
  }
  doc.line(14, y + 10, 70, y + 10);
  doc.setFontSize(9);
  doc.text("Signature et cachet", 14, y + 15);
  doc.save(`recu-${d.receiptNo}.pdf`);
}

export interface BulletinData {
  schoolName: string;
  yearLabel: string;
  className: string;
  studentName: string;
  enrollmentId: string;
  subjects: { id: string; name: string; max_points: number }[];
  grades: GradeLite[];
  places: Partial<Record<Scope, { rank: number | null; size: number }>>;
}

export async function downloadBulletin(d: BulletinData) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(d.schoolName, 14, 15);
  doc.setFontSize(11);
  doc.text(`BULLETIN SCOLAIRE — ${d.yearLabel}`, 14, 22);
  doc.setFont("helvetica", "normal");
  doc.text(`Élève : ${d.studentName}`, 14, 29);
  doc.text(`Classe : ${d.className}`, 150, 29);

  const cols: Scope[] = ["P1", "P2", "EX1", "S1", "P3", "P4", "EX2", "S2", "TOTAL"];
  const head = [
    [
      "Cours",
      "Max",
      ...cols.map(
        (c) => PERIODS.find((p) => p.key === c)?.short ?? (c === "TOTAL" ? "T.G." : `Tot. ${c}`),
      ),
    ],
  ];
  const body = d.subjects.map((s) => [
    s.name,
    String(s.max_points),
    ...cols.map((c) => {
      const v = subjectScore(d.enrollmentId, s, d.grades, c);
      return v ? `${v.obtained}/${v.max}` : "—";
    }),
  ]);
  const totals = cols.map((c) => computeTotals(d.enrollmentId, d.subjects, d.grades, c));
  body.push(["TOTAUX", "", ...totals.map((t) => (t.max ? `${t.obtained}/${t.max}` : "—"))]);
  body.push([
    "POURCENTAGE",
    "",
    ...totals.map((t) => (t.percent !== null ? `${t.percent} %` : "—")),
  ]);
  body.push([
    "PLACE",
    "",
    ...cols.map((c) => {
      const p = d.places[c];
      return p && p.rank ? `${p.rank}/${p.size}` : "—";
    }),
  ]);
  autoTable(doc, {
    startY: 34,
    head,
    body,
    styles: { fontSize: 9, cellPadding: 1.6 },
    headStyles: { fillColor: [24, 64, 128] },
    didParseCell: (h) => {
      if (h.section === "body" && h.row.index >= d.subjects.length)
        h.cell.styles.fontStyle = "bold";
    },
  });
  const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFontSize(10);
  doc.text("Le titulaire", 30, y + 18);
  doc.text("Le chef d'établissement", 200, y + 18);
  doc.save(`bulletin-${d.studentName.replace(/\s+/g, "-")}.pdf`);
}
