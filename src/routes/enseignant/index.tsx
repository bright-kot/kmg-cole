import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Empty, NoYear, Page, Panel } from "@/components/kmg";
import { useData } from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/enseignant/")({
  head: () => ({ meta: [{ title: "Enseignant — KMG École" }] }),
  component: TeacherHome,
});

function TeacherHome() {
  const ctx = useSchool();
  const list = useData(
    ["my-assignments", ctx.userId, ctx.yearId],
    async () => {
      const { data, error } = await supabase
        .from("teacher_assignments")
        .select("id, classes(id,name,year_id), subjects(id,name,max_points)")
        .eq("teacher_id", ctx.userId);
      if (error) throw new Error(error.message);
      return (data ?? []).filter((a) => a.classes?.year_id === ctx.yearId);
    },
    !!ctx.yearId,
  );

  if (!ctx.yearId)
    return (
      <Page title="Mes cours">
        <NoYear />
      </Page>
    );
  const rows = list.data ?? [];
  return (
    <Page title="Mes cours" subtitle={`Année ${ctx.yearLabel}`}>
      <Panel>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : rows.length === 0 ? (
          <Empty>
            Aucun cours ne vous est attribué. Demandez à la direction de vous affecter à une classe.
          </Empty>
        ) : (
          <ul
            className="divide-y divide-border"
            aria-label="Touchez un cours pour saisir les notes"
          >
            {rows.map((a) => (
              <li key={a.id}>
                <Link
                  to="/enseignant/notes/$subjectId"
                  params={{ subjectId: a.subjects?.id ?? "" }}
                  search={{ period: "P1" }}
                  className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{a.subjects?.name}</div>
                    <div className="truncate text-sm text-muted-foreground">{a.classes?.name}</div>
                  </div>
                  <span className="text-xs text-muted-foreground">/{a.subjects?.max_points}</span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
