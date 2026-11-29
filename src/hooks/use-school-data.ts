import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cached } from "@/lib/offline";
import type { SchoolCtx } from "@/lib/school-context";

export async function fetchAll<T>(
  make: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await make(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function useData<T>(
  key: (string | null | undefined)[],
  fn: () => Promise<T>,
  enabled = true,
) {
  return useQuery({ queryKey: key, queryFn: () => cached(key.join("|"), fn), enabled });
}

export interface StudentRow {
  id: string;
  last_name: string;
  post_name: string | null;
  first_name: string | null;
  matricule: string | null;
  sex: string | null;
}
export interface EnrollmentRow {
  id: string;
  class_id: string;
  student_id: string;
  students: StudentRow | null;
}

export function studentName(
  s: Pick<StudentRow, "last_name" | "post_name" | "first_name"> | null | undefined,
) {
  if (!s) return "—";
  return [s.last_name, s.post_name, s.first_name].filter(Boolean).join(" ");
}

export function useYears(ctx: SchoolCtx) {
  return useData(["years", ctx.schoolId], async () => {
    const { data, error } = await supabase
      .from("academic_years")
      .select("*")
      .eq("school_id", ctx.schoolId)
      .order("label", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}

export function useClasses(ctx: SchoolCtx) {
  return useData(
    ["classes", ctx.yearId],
    async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("*")
        .eq("year_id", ctx.yearId!)
        .order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    !!ctx.yearId,
  );
}

export function useSubjects(ctx: SchoolCtx) {
  return useData(["subjects", ctx.schoolId, ctx.yearId], async () => {
    const { data, error } = await supabase
      .from("subjects")
      .select("*")
      .eq("school_id", ctx.schoolId)
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}

export function useEnrollments(ctx: SchoolCtx) {
  return useData(
    ["enrollments", ctx.yearId],
    async () => {
      const rows = await fetchAll<EnrollmentRow>(
        (a, b) =>
          supabase
            .from("enrollments")
            .select(
              "id,class_id,student_id,students(id,last_name,post_name,first_name,matricule,sex)",
            )
            .eq("year_id", ctx.yearId!)
            .range(a, b) as never,
      );
      return rows.sort((x, y) => studentName(x.students).localeCompare(studentName(y.students)));
    },
    !!ctx.yearId,
  );
}

export function useFees(ctx: SchoolCtx) {
  return useData(
    ["fees", ctx.yearId],
    async () => {
      const { data, error } = await supabase
        .from("fee_items")
        .select("*")
        .eq("year_id", ctx.yearId!)
        .order("tranche");
      if (error) throw new Error(error.message);
      return (data ?? []).map((f) => ({ ...f, amount: Number(f.amount) }));
    },
    !!ctx.yearId,
  );
}

export function usePayments(ctx: SchoolCtx) {
  return useData(["payments", ctx.schoolId], async () => {
    const rows = await fetchAll((a, b) =>
      supabase
        .from("payments")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .order("paid_at", { ascending: false })
        .range(a, b),
    );
    return rows.map((p) => ({ ...p, amount: Number(p.amount) }));
  });
}

export function useMembers(ctx: SchoolCtx) {
  return useData(["members", ctx.schoolId], async () => {
    const [m, r] = await Promise.all([
      supabase.from("members").select("*").eq("school_id", ctx.schoolId).order("full_name"),
      supabase.from("user_roles").select("user_id,role").eq("school_id", ctx.schoolId),
    ]);
    if (m.error) throw new Error(m.error.message);
    if (r.error) throw new Error(r.error.message);
    return (m.data ?? []).map((x) => ({
      ...x,
      roles: (r.data ?? []).filter((y) => y.user_id === x.user_id).map((y) => y.role),
    }));
  });
}

export function useGrades(key: string, subjectIds: string[]) {
  return useData(
    ["grades", key, subjectIds.join(",")],
    async () => {
      if (subjectIds.length === 0) return [];
      const rows = await fetchAll((a, b) =>
        supabase
          .from("grades")
          .select("enrollment_id,subject_id,period,score")
          .in("subject_id", subjectIds)
          .range(a, b),
      );
      return rows.map((g) => ({ ...g, score: Number(g.score) }));
    },
    subjectIds.length > 0,
  );
}

export function useAssignments(ctx: SchoolCtx) {
  return useData(["assignments", ctx.schoolId], async () => {
    const { data, error } = await supabase
      .from("teacher_assignments")
      .select("id,teacher_id,class_id,subject_id")
      .eq("school_id", ctx.schoolId);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}

/** All students of the school, enrolled this year or not (for re-enrolment). */
export function useStudents(ctx: SchoolCtx) {
  return useData(["students", ctx.schoolId], async () => {
    const rows = await fetchAll<StudentRow & { birth_date: string | null }>((a, b) =>
      supabase
        .from("students")
        .select("id,last_name,post_name,first_name,matricule,sex,birth_date")
        .eq("school_id", ctx.schoolId)
        .order("last_name")
        .range(a, b),
    );
    return rows;
  });
}

export function useParentLinks(ctx: SchoolCtx) {
  return useData(["parent-links", ctx.schoolId], async () => {
    const { data, error } = await supabase
      .from("parent_students")
      .select("id,parent_id,student_id")
      .eq("school_id", ctx.schoolId);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}

/** Periods closed by the direction, per class. */
export function useGradeLocks(ctx: SchoolCtx) {
  return useData(["grade-locks", ctx.schoolId], async () => {
    const { data, error } = await supabase
      .from("grade_locks")
      .select("id,class_id,period")
      .eq("school_id", ctx.schoolId);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}

/** Payment reminders sent to parents, most recent first. */
export function useReminders(ctx: SchoolCtx) {
  return useData(["reminders", ctx.schoolId], async () => {
    const rows = await fetchAll((a, b) =>
      supabase
        .from("reminders")
        .select("id,student_id,message,sent_at,read_at")
        .eq("school_id", ctx.schoolId)
        .order("sent_at", { ascending: false })
        .range(a, b),
    );
    return rows;
  });
}
