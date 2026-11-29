// Pure grade computations (RDC model: P1, P2, Examen 1 | P3, P4, Examen 2; exam max = 2 × period max).
export type PeriodKey = "P1" | "P2" | "EX1" | "P3" | "P4" | "EX2";

export const PERIODS: {
  key: PeriodKey;
  label: string;
  short: string;
  semester: 1 | 2;
  exam: boolean;
}[] = [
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
  return {
    obtained: round2(obtained),
    max,
    percent: max > 0 ? round2((obtained / max) * 100) : null,
  };
}

/** Standard competition ranking: equal percentages share a rank (1, 1, 3). Students without grades are unranked. */
export function rankResults(
  items: { enrollmentId: string; obtained: number; max: number; percent: number | null }[],
): Result[] {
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

export function classResults(
  enrollmentIds: string[],
  subjects: SubjectLite[],
  grades: GradeLite[],
  scope: Scope,
): Result[] {
  return rankResults(
    enrollmentIds.map((id) => ({
      enrollmentId: id,
      ...computeTotals(id, subjects, grades, scope),
    })),
  );
}

/** Score of one subject in one scope for one enrollment, or null if none entered. */
export function subjectScore(
  enrollmentId: string,
  subject: SubjectLite,
  grades: GradeLite[],
  scope: Scope,
) {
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

/**
 * Reads a score typed by a teacher ("12", "12,5", " 7.25 "). Empty means "nothing to save".
 * Returns an error message in French when the value cannot be accepted.
 */
export function parseScore(
  input: string,
  max: number,
): { value: number | null } | { error: string } {
  const v = input.trim().replace(",", ".");
  if (v === "") return { value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return { error: "Note invalide (ex. 12 ou 12,5)" };
  const n = Number(v);
  if (n > max) return { error: `Maximum ${max}` };
  return { value: n };
}

export interface GradeOpInput {
  schoolId: string;
  enrollmentId: string;
  subjectId: string;
  period: PeriodKey;
  score: number;
  studentName: string;
  /** When the teacher typed it: the most recent entry wins when offline entries arrive late. */
  at: number;
}

/** Outbox operation for one grade: one stable id per (student, course, period), so a correction replaces it. */
export function gradeOp(g: GradeOpInput) {
  return {
    id: `grade:${g.enrollmentId}:${g.subjectId}:${g.period}`,
    table: "grades" as const,
    onConflict: "enrollment_id,subject_id,period",
    label: `Note ${g.period} de ${g.studentName}`,
    payload: {
      school_id: g.schoolId,
      enrollment_id: g.enrollmentId,
      subject_id: g.subjectId,
      period: g.period,
      score: g.score,
      client_updated_at: new Date(g.at).toISOString(),
    },
  };
}

/** Server grades with the not-yet-sent ones on top, so the teacher sees what was typed offline. */
export function withPending(
  grades: GradeLite[],
  pending: { table: string; payload: Record<string, unknown> }[],
): (GradeLite & { pending?: true })[] {
  const out = new Map<string, GradeLite & { pending?: true }>();
  const key = (g: { enrollment_id: unknown; subject_id: unknown; period: unknown }) =>
    `${g.enrollment_id}:${g.subject_id}:${g.period}`;
  for (const g of grades) out.set(key(g), g);
  for (const op of pending) {
    if (op.table !== "grades") continue;
    const p = op.payload as unknown as GradeLite;
    out.set(key(p), {
      enrollment_id: p.enrollment_id,
      subject_id: p.subject_id,
      period: p.period,
      score: Number(p.score),
      pending: true,
    });
  }
  return [...out.values()];
}

/** Rank of one enrollment in its class for each scope, as printed on the report card ("3/25"). */
export function placesFor(
  enrollmentId: string,
  classEnrollmentIds: string[],
  subjects: SubjectLite[],
  grades: GradeLite[],
  scopes: Scope[] = SCOPES.map((s) => s.key),
): Partial<Record<Scope, { rank: number | null; size: number }>> {
  const out: Partial<Record<Scope, { rank: number | null; size: number }>> = {};
  for (const scope of scopes) {
    const results = classResults(classEnrollmentIds, subjects, grades, scope);
    const ranked = results.filter((r) => r.rank !== null);
    out[scope] = {
      rank: results.find((r) => r.enrollmentId === enrollmentId)?.rank ?? null,
      size: ranked.length,
    };
  }
  return out;
}
