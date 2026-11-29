import { createFileRoute } from "@tanstack/react-router";
import { Empty, Page, Panel } from "@/components/kmg";
import { studentName, useData } from "@/hooks/use-school-data";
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
  return (
    <Page title="Mes enfants" subtitle={ctx.yearLabel ? `Année ${ctx.yearLabel}` : ""}>
      <Panel>
        {kids.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : rows.length === 0 ? (
          <Empty>Aucun enfant n'est lié à votre compte. Contactez la direction de l'école.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((k) => (
              <li key={k.student_id} className="py-3">
                <div className="truncate font-semibold">{studentName(k.students)}</div>
                <div className="truncate text-sm text-muted-foreground">
                  {k.className ?? "Non inscrit cette année"}
                  {k.students?.matricule ? ` · Matricule ${k.students.matricule}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
