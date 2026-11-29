import { describe, expect, it } from "vitest";
import {
  classResults,
  computeTotals,
  gradeOp,
  maxFor,
  parseScore,
  placesFor,
  rankResults,
  withPending,
} from "@/lib/grades";

const subjects = [
  { id: "math", max_points: 20 },
  { id: "fr", max_points: 10 },
];

describe("maxFor", () => {
  it("doubles the maximum for exams", () => {
    expect(maxFor(20, "P1")).toBe(20);
    expect(maxFor(20, "EX1")).toBe(40);
  });
});

describe("computeTotals", () => {
  it("computes semester totals and percentage over entered grades", () => {
    const grades = [
      { enrollment_id: "a", subject_id: "math", period: "P1", score: 15 },
      { enrollment_id: "a", subject_id: "math", period: "EX1", score: 30 },
      { enrollment_id: "a", subject_id: "fr", period: "P1", score: 5 },
      { enrollment_id: "a", subject_id: "fr", period: "P3", score: 10 },
    ];
    // S1: 15/20 + 30/40 + 5/10 = 50/70
    expect(computeTotals("a", subjects, grades, "S1")).toEqual({
      obtained: 50,
      max: 70,
      percent: 71.43,
    });
    expect(computeTotals("a", subjects, grades, "TOTAL")).toEqual({
      obtained: 60,
      max: 80,
      percent: 75,
    });
  });
  it("returns no percentage when nothing is entered", () => {
    expect(computeTotals("z", subjects, [], "P1").percent).toBeNull();
  });
});

describe("rankResults", () => {
  it("gives equal percentages the same place and skips the next", () => {
    const r = rankResults([
      { enrollmentId: "a", obtained: 8, max: 10, percent: 80 },
      { enrollmentId: "b", obtained: 9, max: 10, percent: 90 },
      { enrollmentId: "c", obtained: 8, max: 10, percent: 80 },
      { enrollmentId: "d", obtained: 5, max: 10, percent: 50 },
      { enrollmentId: "e", obtained: 0, max: 0, percent: null },
    ]);
    const rank = Object.fromEntries(r.map((x) => [x.enrollmentId, x.rank]));
    expect(rank).toEqual({ b: 1, a: 2, c: 2, d: 4, e: null });
  });
  it("ranks a class for one period", () => {
    const grades = [
      { enrollment_id: "a", subject_id: "math", period: "P1", score: 10 },
      { enrollment_id: "b", subject_id: "math", period: "P1", score: 18 },
    ];
    const r = classResults(["a", "b"], subjects, grades, "P1");
    expect(r.find((x) => x.enrollmentId === "b")?.rank).toBe(1);
    expect(r.find((x) => x.enrollmentId === "a")?.percent).toBe(50);
  });
});

describe("parseScore", () => {
  it("accepts integers and decimals with a comma or a dot", () => {
    expect(parseScore("12", 20)).toEqual({ value: 12 });
    expect(parseScore(" 12,5 ", 20)).toEqual({ value: 12.5 });
    expect(parseScore("7.25", 10)).toEqual({ value: 7.25 });
    expect(parseScore("0", 10)).toEqual({ value: 0 });
  });
  it("treats an empty field as nothing to save", () => {
    expect(parseScore("  ", 20)).toEqual({ value: null });
  });
  it("refuses values above the maximum, negatives and text", () => {
    expect(parseScore("21", 20)).toEqual({ error: "Maximum 20" });
    expect(parseScore("40", 40)).toEqual({ value: 40 });
    expect(parseScore("-1", 20)).toHaveProperty("error");
    expect(parseScore("douze", 20)).toHaveProperty("error");
    expect(parseScore("12,345", 20)).toHaveProperty("error");
  });
});

describe("gradeOp / withPending", () => {
  const base = {
    schoolId: "s",
    enrollmentId: "e1",
    subjectId: "math",
    period: "P1" as const,
    studentName: "KABILA Jean",
  };
  it("uses one stable id per student, course and period, and sends the typing time", () => {
    const a = gradeOp({ ...base, score: 12, at: Date.UTC(2026, 10, 29, 9) });
    const b = gradeOp({ ...base, score: 14, at: Date.UTC(2026, 10, 29, 10) });
    expect(a.id).toBe(b.id);
    expect(b.payload).toMatchObject({ score: 14, client_updated_at: "2026-11-29T10:00:00.000Z" });
    expect(a.onConflict).toBe("enrollment_id,subject_id,period");
  });
  it("shows pending grades over the server ones", () => {
    const server = [
      { enrollment_id: "e1", subject_id: "math", period: "P1", score: 10 },
      { enrollment_id: "e2", subject_id: "math", period: "P1", score: 8 },
    ];
    const op = gradeOp({ ...base, score: 15, at: 1 });
    const merged = withPending(server, [op, { table: "payments", payload: {} }]);
    expect(merged).toHaveLength(2);
    expect(merged.find((g) => g.enrollment_id === "e1")).toEqual({
      ...server[0],
      score: 15,
      pending: true,
    });
    expect(merged.find((g) => g.enrollment_id === "e2")?.pending).toBeUndefined();
  });
});

describe("placesFor", () => {
  it("gives the rank among graded classmates for each scope", () => {
    const grades = [
      { enrollment_id: "a", subject_id: "math", period: "P1", score: 10 },
      { enrollment_id: "b", subject_id: "math", period: "P1", score: 18 },
      { enrollment_id: "c", subject_id: "math", period: "P1", score: 14 },
      { enrollment_id: "a", subject_id: "math", period: "P2", score: 20 },
    ];
    const p = placesFor("a", ["a", "b", "c", "d"], subjects, grades, ["P1", "P2", "P3"]);
    expect(p.P1).toEqual({ rank: 3, size: 3 });
    expect(p.P2).toEqual({ rank: 1, size: 1 });
    expect(p.P3).toEqual({ rank: null, size: 0 });
  });
});
