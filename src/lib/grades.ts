// Pure grade computations (RDC model: P1, P2, Examen 1 | P3, P4, Examen 2; exam max = 2 × period max).
export type PeriodKey = "P1" | "P2" | "EX1" | "P3" | "P4" | "EX2";

export const PERIODS: { key: PeriodKey; label: string; short: string; semester: 1 | 2; exam: boolean }[] = [
  { key: "P1", label: "1re période", short: "P1", semester: 1, exam: false },
  { key: "P2", label: "2e période", short: "P2", semester: 1, exam: false },
  { key: "EX1", label: "Examen 1er semestre", short: "Ex.1", semester: 1, exam: true },
  { key: "P3", label: "3e période", short: "P3", semester: 2, exam: false },
  { key: "P4", label: "4e période", short: "P4", semester: 2, exam: false },
  { key: "EX2", label: "Examen 2e semestre", short: "Ex.2", semester: 2, exam: true },
];

export type Scope = PeriodKey | "S1" | "S2" | "TOTAL";

export const SCOPES: { key: Scope; label: string }[] = [
  ...PERIODS.map((p) => ({ key: p.key as Scope, label: p.label })),
  { key: "S1", label: "1er semestre" },
  { key: "S2", label: "2e semestre" },
  { key: "TOTAL", label: "Total général" },
];

export function periodsInScope(scope: Scope): PeriodKey[] {
  if (scope === "S1") return ["P1", "P2", "EX1"];
  if (scope === "S2") return ["P3", "P4", "EX2"];
  if (scope === "TOTAL") return ["P1", "P2", "EX1", "P3", "P4", "EX2"];
  return [scope];
}

export function maxFor(maxPoints: number, period: PeriodKey): number {
  return period === "EX1" || period === "EX2" ? maxPoints * 2 : maxPoints;
}

export interface SubjectLite {
  id: string;
  max_points: number;
}
export interface GradeLite {
  enrollment_id: string;
  subject_id: string;
  period: string;
  score: number;
}

export interface Result {
  enrollmentId: string;
  obtained: number;
  max: number;
  percent: number | null;
  rank: number | null;
}

/** Totals for one enrollment over a scope. Only entered grades count (obtained and max). */
export function computeTotals(
  enrollmentId: string,
  subjects: SubjectLite[],
  grades: GradeLite[],
  scope: Scope,
): { obtained: number; max: number; percent: number | null } {
  const periods = periodsInScope(scope);
  const subjectMax = new Map(subjects.map((s) => [s.id, s.max_points]));
  let obtained = 0;
  let max = 0;
  for (const g of grades) {
    if (g.enrollment_id !== enrollmentId) continue;
    if (!periods.includes(g.period as PeriodKey)) continue;
    const mp = subjectMax.get(g.subject_id);
    if (mp === undefined) continue;
    obtained += Number(g.score);
    max += maxFor(mp, g.period as PeriodKey);
  }
  return { obtained: round2(obtained), max, percent: max > 0 ? round2((obtained / max) * 100) : null };
}

/** Standard competition ranking: equal percentages share a rank (1, 1, 3). Students without grades are unranked. */
export function rankResults(items: { enrollmentId: string; obtained: number; max: number; percent: number | null }[]): Result[] {
  const ranked = items
    .filter((i) => i.percent !== null)
    .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));
  const rankById = new Map<string, number>();
  ranked.forEach((item, idx) => {
    const prev = ranked[idx - 1];
    if (prev && prev.percent === item.percent) {
      rankById.set(item.enrollmentId, rankById.get(prev.enrollmentId) ?? idx + 1);
    } else {
      rankById.set(item.enrollmentId, idx + 1);
    }
  });
  return items.map((i) => ({ ...i, rank: rankById.get(i.enrollmentId) ?? null }));
}

export function classResults(enrollmentIds: string[], subjects: SubjectLite[], grades: GradeLite[], scope: Scope): Result[] {
  return rankResults(enrollmentIds.map((id) => ({ enrollmentId: id, ...computeTotals(id, subjects, grades, scope) })));
}

/** Score of one subject in one scope for one enrollment, or null if none entered. */
export function subjectScore(enrollmentId: string, subject: SubjectLite, grades: GradeLite[], scope: Scope) {
  const periods = periodsInScope(scope);
  let obtained = 0;
  let max = 0;
  let any = false;
  for (const g of grades) {
    if (g.enrollment_id !== enrollmentId || g.subject_id !== subject.id) continue;
    if (!periods.includes(g.period as PeriodKey)) continue;
    any = true;
    obtained += Number(g.score);
    max += maxFor(subject.max_points, g.period as PeriodKey);
  }
  return any ? { obtained: round2(obtained), max } : null;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}
