import { describe, expect, it } from "vitest";
import { classResults, computeTotals, maxFor, rankResults } from "@/lib/grades";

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
    expect(computeTotals("a", subjects, grades, "S1")).toEqual({ obtained: 50, max: 70, percent: 71.43 });
    expect(computeTotals("a", subjects, grades, "TOTAL")).toEqual({ obtained: 60, max: 80, percent: 75 });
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
