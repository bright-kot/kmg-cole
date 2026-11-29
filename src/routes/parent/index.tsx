import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Empty, Page, Panel } from "@/components/kmg";
import {
  studentName,
  useData,
  useEnrollments,
  useFees,
  usePayments,
  useReminders,
} from "@/hooks/use-school-data";
import { balanceFor, formatRemaining } from "@/lib/fees";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/parent/")({
  head: () => ({ meta: [{ title: "Parent — KMG École" }] }),
  component: ParentHome,
});

function ParentHome() {
  const ctx = useSchool();
  const kids = useData(["my-children", ctx.userId, ctx.yearId], async () => {
    const { data, error } = await supabase
      .from("parent_students")
      .select("student_id, students(id,last_name,post_name,first_name,matricule)")
      .eq("parent_id", ctx.userId)
      .eq("school_id", ctx.schoolId);
    if (error) throw new Error(error.message);
    const ids = (data ?? []).map((d) => d.student_id);
    const enr =
      ids.length && ctx.yearId
        ? await supabase
            .from("enrollments")
            .select("student_id, classes(name)")
            .in("student_id", ids)
            .eq("year_id", ctx.yearId)
        : { data: [], error: null };
    if (enr.error) throw new Error(enr.error.message);
    return (data ?? []).map((d) => ({
      ...d,
      className: enr.data?.find((e) => e.student_id === d.student_id)?.classes?.name ?? null,
    }));
  });

  const rows = kids.data ?? [];
  const enrollments = useEnrollments(ctx).data ?? [];
  const fees = useFees(ctx).data ?? [];
  const payments = usePayments(ctx).data ?? [];
  const reminders = useReminders(ctx).data ?? [];
  const summary = (studentId: string) => {
    const e = enrollments.find((x) => x.student_id === studentId);
    const unread = reminders.filter((r) => r.student_id === studentId && !r.read_at).length;
    if (!e) return { owed: "", unread };
    const b = balanceFor(e.id, e.class_id, fees, payments);
    return { owed: b.hasDebt ? formatRemaining(b.totals) : "", unread };
  };
  return (
    <Page title="Mes enfants" subtitle={ctx.yearLabel ? `Année ${ctx.yearLabel}` : ""}>
      <Panel>
        {kids.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : rows.length === 0 ? (
          <Empty>Aucun enfant n'est lié à votre compte. Contactez la direction de l'école.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((k) => {
              const s = summary(k.student_id);
              const body = (
                <>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{studentName(k.students)}</div>
                    <div className="truncate text-sm text-muted-foreground">
                      {k.className ?? "Non inscrit cette année"}
                      {k.students?.matricule ? ` · Matricule ${k.students.matricule}` : ""}
                    </div>
                    {s.owed ? (
                      <div className="text-sm font-semibold text-destructive">Reste {s.owed}</div>
                    ) : null}
                    {s.unread > 0 ? (
                      <div className="text-sm font-semibold text-primary">
                        {s.unread} rappel(s) non lu(s)
                      </div>
                    ) : null}
                  </div>
                  {k.className ? <ChevronRight className="size-5 text-muted-foreground" /> : null}
                </>
              );
              return (
                <li key={k.student_id}>
                  {k.className ? (
                    <Link
                      to="/parent/enfant/$studentId"
                      params={{ studentId: k.student_id }}
                      search={{ tab: "notes" }}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
