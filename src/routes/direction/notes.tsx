import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { Empty, NoYear, NSelect, Page, Panel } from "@/components/kmg";
import { must, useAction } from "@/hooks/use-action";
import {
  studentName,
  useClasses,
  useEnrollments,
  useGradeLocks,
  useGrades,
  useSubjects,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import {
  classResults,
  periodsInScope,
  PERIODS,
  SCOPES,
  subjectScore,
  type PeriodKey,
  type Scope,
} from "@/lib/grades";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/direction/notes")({
  head: () => ({ meta: [{ title: "Notes — KMG École" }] }),
  component: NotesPage,
});

function NotesPage() {
  const ctx = useSchool();
  const classes = useClasses(ctx).data ?? [];
  const [picked, setPicked] = useState("");
  const classId = picked || classes[0]?.id || "";

  if (!ctx.yearId)
    return (
      <Page title="Notes">
        <NoYear />
      </Page>
    );

  return (
    <Page title="Notes" subtitle={`Année ${ctx.yearLabel}`}>
      {classes.length === 0 ? (
        <Empty>Aucune classe. Créez d'abord les classes et leurs cours.</Empty>
      ) : (
        <>
          <NSelect aria-label="Classe" value={classId} onChange={(e) => setPicked(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NSelect>
          {classId ? <ClassNotes key={classId} classId={classId} /> : null}
        </>
      )}
    </Page>
  );
}

function ClassNotes({ classId }: { classId: string }) {
  const ctx = useSchool();
  const subjects = (useSubjects(ctx).data ?? []).filter((s) => s.class_id === classId);
  const students = (useEnrollments(ctx).data ?? []).filter((e) => e.class_id === classId);
  const grades = useGrades(
    `class:${classId}`,
    subjects.map((s) => s.id),
  );
  const locks = (useGradeLocks(ctx).data ?? []).filter((l) => l.class_id === classId);
  const [scope, setScope] = useState<Scope>("P1");
  const [open, setOpen] = useState<string | null>(null);
  const { run, busy } = useAction();

  function toggleLock(period: PeriodKey, label: string) {
    const lock = locks.find((l) => l.period === period);
    if (lock) {
      if (!confirm(`Rouvrir la ${label} ? Les enseignants pourront de nouveau modifier les notes.`))
        return;
      void run(
        `${label} rouverte`,
        () => must(supabase.from("grade_locks").delete().eq("id", lock.id)),
        ["grade-locks"],
      );
    } else {
      if (!confirm(`Clôturer la ${label} ? Plus aucune note ne pourra être ajoutée ni modifiée.`))
        return;
      void run(
        `${label} clôturée`,
        () =>
          must(
            supabase
              .from("grade_locks")
              .insert({ school_id: ctx.schoolId, class_id: classId, period }),
          ),
        ["grade-locks"],
      );
    }
  }

  const list = grades.data ?? [];
  const results = classResults(
    students.map((s) => s.id),
    subjects,
    list,
    scope,
  );
  const byId = new Map(results.map((r) => [r.enrollmentId, r]));
  const sorted = [...students].sort(
    (a, b) => (byId.get(a.id)?.rank ?? Infinity) - (byId.get(b.id)?.rank ?? Infinity),
  );
  const periods = periodsInScope(scope);
  const expected = students.length * subjects.length * periods.length;
  const enteredCount = list.filter((g) => periods.includes(g.period as PeriodKey)).length;

  return (
    <>
      <Panel title="Clôture des périodes">
        <div className="grid grid-cols-3 gap-2">
          {PERIODS.map((p) => {
            const isLocked = locks.some((l) => l.period === p.key);
            const Icon = isLocked ? Lock : LockOpen;
            return (
              <button
                key={p.key}
                type="button"
                disabled={busy}
                aria-pressed={isLocked}
                aria-label={`${p.label} : ${isLocked ? "clôturée, toucher pour rouvrir" : "ouverte, toucher pour clôturer"}`}
                onClick={() => toggleLock(p.key, p.label)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-sm font-semibold",
                  isLocked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {p.short}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Une période clôturée (cadenas fermé) n'accepte plus de note.
        </p>
      </Panel>

      <Panel
        title="Résultats"
        right={
          <NSelect
            aria-label="Période des résultats"
            value={scope}
            onChange={(e) => setScope(e.target.value as Scope)}
            className="h-9 w-auto"
          >
            {SCOPES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </NSelect>
        }
      >
        {subjects.length === 0 ? (
          <Empty>Cette classe n'a pas encore de cours.</Empty>
        ) : students.length === 0 ? (
          <Empty>Aucun élève inscrit dans cette classe.</Empty>
        ) : grades.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {enteredCount}/{expected} notes saisies
            </p>
            <ol className="divide-y divide-border">
              {sorted.map((s) => {
                const r = byId.get(s.id);
                const isOpen = open === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : s.id)}
                      className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto_auto] items-center gap-2 py-2 text-left"
                    >
                      <span className="text-center text-sm font-bold text-primary">
                        {r?.rank ?? "—"}
                      </span>
                      <span className="truncate text-sm font-medium">
                        {studentName(s.students)}
                      </span>
                      <span className="text-right text-sm tabular-nums">
                        {r?.percent !== null && r?.percent !== undefined ? (
                          <>
                            <span className="font-semibold">{r.percent} %</span>
                            <span className="block text-xs text-muted-foreground">
                              {r.obtained}/{r.max}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </span>
                      <ChevronDown
                        className={cn("size-4 transition-transform", isOpen && "rotate-180")}
                        aria-hidden
                      />
                    </button>
                    {isOpen ? (
                      <ul className="mb-2 space-y-1 rounded-lg bg-muted p-2 text-sm">
                        {subjects.map((sub) => {
                          const sc = subjectScore(s.id, sub, list, scope);
                          return (
                            <li key={sub.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                              <span className="truncate">{sub.name}</span>
                              <span className="tabular-nums">
                                {sc ? `${sc.obtained}/${sc.max}` : "—"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </Panel>
    </>
  );
}
