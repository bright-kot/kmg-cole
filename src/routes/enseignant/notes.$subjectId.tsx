import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Clock, Lock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Empty, NoYear, Page, Panel } from "@/components/kmg";
import { Input } from "@/components/ui/input";
import {
  studentName,
  useData,
  useEnrollments,
  useGradeLocks,
  useGrades,
  type EnrollmentRow,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { useSync } from "@/hooks/use-sync";
import { supabase } from "@/integrations/supabase/client";
import {
  gradeOp,
  maxFor,
  parseScore,
  PERIODS,
  round2,
  withPending,
  type PeriodKey,
} from "@/lib/grades";
import { enqueue, onSynced } from "@/lib/offline";
import { cn } from "@/lib/utils";

const PERIOD_KEYS = PERIODS.map((p) => p.key);

export const Route = createFileRoute("/enseignant/notes/$subjectId")({
  head: () => ({ meta: [{ title: "Saisie des notes — KMG École" }] }),
  validateSearch: (s: Record<string, unknown>): { period: PeriodKey } => ({
    period: PERIOD_KEYS.includes(s["period"] as PeriodKey) ? (s["period"] as PeriodKey) : "P1",
  }),
  component: GradeEntry,
});

function GradeEntry() {
  const { subjectId } = Route.useParams();
  const { period } = Route.useSearch();
  const ctx = useSchool();
  const qc = useQueryClient();
  const sync = useSync();

  const course = useData(["my-course", ctx.userId, subjectId], async () => {
    const { data, error } = await supabase
      .from("teacher_assignments")
      .select("class_id, classes(name), subjects(name,max_points)")
      .eq("teacher_id", ctx.userId)
      .eq("subject_id", subjectId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });
  const enrollments = useEnrollments(ctx);
  const grades = useGrades(`subject:${subjectId}`, [subjectId]);
  const locks = useGradeLocks(ctx);

  // Grades sent from this phone: reload so the list shows the server values.
  useEffect(() => onSynced(() => void qc.invalidateQueries({ queryKey: ["grades"] })), [qc]);

  const classId = course.data?.class_id;
  const students = useMemo(
    () => (enrollments.data ?? []).filter((e) => e.class_id === classId),
    [enrollments.data, classId],
  );
  const merged = useMemo(
    () => withPending(grades.data ?? [], sync.pending),
    [grades.data, sync.pending],
  );

  if (!ctx.yearId)
    return (
      <Page title="Saisie des notes">
        <NoYear />
      </Page>
    );
  if (course.isLoading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (!course.data)
    return (
      <Page title="Saisie des notes">
        <Empty>Ce cours ne vous est pas attribué.</Empty>
      </Page>
    );

  const maxPoints = course.data.subjects?.max_points ?? 10;
  const max = maxFor(maxPoints, period);
  const locked = (locks.data ?? []).some((l) => l.class_id === classId && l.period === period);
  const scores = new Map(
    merged
      .filter((g) => g.subject_id === subjectId && g.period === period)
      .map((g) => [g.enrollment_id, g]),
  );
  const entered = students.filter((s) => scores.has(s.id));
  const avg =
    entered.length > 0
      ? round2(entered.reduce((t, s) => t + Number(scores.get(s.id)!.score), 0) / entered.length)
      : null;

  return (
    <Page
      title={course.data.subjects?.name ?? "Cours"}
      subtitle={`${course.data.classes?.name ?? ""} — sur ${max}`}
      actions={
        <Link
          to="/enseignant"
          className="inline-flex items-center gap-1 text-sm font-medium text-primary"
        >
          <ArrowLeft className="size-4" /> Mes cours
        </Link>
      }
    >
      <div
        role="tablist"
        aria-label="Période"
        className="grid grid-cols-6 gap-1 rounded-lg bg-muted p-1"
      >
        {PERIODS.map((p) => {
          const isLocked = (locks.data ?? []).some(
            (l) => l.class_id === classId && l.period === p.key,
          );
          return (
            <Link
              key={p.key}
              role="tab"
              aria-selected={p.key === period}
              aria-label={`${p.label}${isLocked ? " (clôturée)" : ""}`}
              to="/enseignant/notes/$subjectId"
              params={{ subjectId }}
              search={{ period: p.key }}
              replace
              className={cn(
                "flex items-center justify-center gap-0.5 rounded-md py-2 text-xs font-semibold text-muted-foreground",
                p.key === period && "bg-card text-primary shadow-sm",
              )}
            >
              {p.short}
              {isLocked ? <Lock className="size-3" aria-hidden /> : null}
            </Link>
          );
        })}
      </div>

      {locked ? (
        <p className="flex items-center gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
          <Lock className="size-4 shrink-0" />
          Période clôturée par la direction : les notes ne peuvent plus être modifiées.
        </p>
      ) : null}

      <Panel
        title={`${PERIODS.find((p) => p.key === period)?.label} — ${entered.length}/${students.length} notes`}
        right={
          avg !== null ? (
            <span className="text-sm text-muted-foreground">
              Moyenne {avg}/{max}
            </span>
          ) : null
        }
      >
        {enrollments.isLoading || grades.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : students.length === 0 ? (
          <Empty>Aucun élève inscrit dans cette classe.</Empty>
        ) : (
          <ol className="divide-y divide-border">
            {students.map((s, i) => {
              const g = scores.get(s.id);
              return (
                <ScoreRow
                  // Remount when the saved value changes so the field shows it.
                  key={`${s.id}:${period}:${g?.score ?? ""}`}
                  index={i}
                  student={s}
                  saved={g ? Number(g.score) : null}
                  pending={!!g?.pending}
                  max={max}
                  disabled={locked}
                  onSave={(score) =>
                    enqueue(
                      gradeOp({
                        schoolId: ctx.schoolId,
                        enrollmentId: s.id,
                        subjectId,
                        period,
                        score,
                        studentName: studentName(s.students),
                        at: Date.now(),
                      }),
                    )
                  }
                />
              );
            })}
          </ol>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">
        Les notes sont gardées sur ce téléphone et envoyées dès qu'il y a internet. Touchez « Entrée
        » pour passer à l'élève suivant.
      </p>
    </Page>
  );
}

function ScoreRow({
  index,
  student,
  saved,
  pending,
  max,
  disabled,
  onSave,
}: {
  index: number;
  student: EnrollmentRow;
  saved: number | null;
  pending: boolean;
  max: number;
  disabled: boolean;
  onSave: (score: number) => Promise<void>;
}) {
  const [text, setText] = useState(saved === null ? "" : String(saved).replace(".", ","));
  const [error, setError] = useState<string | null>(null);
  const name = studentName(student.students);

  function commit() {
    const r = parseScore(text, max);
    if ("error" in r) {
      setError(r.error);
      return;
    }
    setError(null);
    if (r.value === null || r.value === saved) return;
    void onSave(r.value);
  }

  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)_5rem] items-center gap-2 py-2">
      <span className="text-right text-xs text-muted-foreground">{index + 1}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{name}</span>
        {error ? (
          <span className="block text-xs text-destructive">{error}</span>
        ) : pending ? (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3" /> Pas encore envoyée
          </span>
        ) : null}
      </span>
      <Input
        aria-label={`Note de ${name}`}
        aria-invalid={!!error}
        data-score-index={index}
        inputMode="decimal"
        enterKeyHint="next"
        autoComplete="off"
        disabled={disabled}
        placeholder={`/${max}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          commit();
          const next = document.querySelector<HTMLInputElement>(
            `[data-score-index="${index + 1}"]`,
          );
          if (next) next.focus();
          else e.currentTarget.blur();
        }}
        className={cn("h-10 text-right", error && "border-destructive")}
      />
    </li>
  );
}
