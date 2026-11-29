import { createFileRoute } from "@tanstack/react-router";
import { UserPlus, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Empty, Field, NoYear, NSelect, Page, Panel } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { must, useAction } from "@/hooks/use-action";
import {
  studentName,
  useClasses,
  useEnrollments,
  useMembers,
  useParentLinks,
  useStudents,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { deleteBlocker, matchesSearch, normalizeStudent, type StudentInput } from "@/lib/admin";

export const Route = createFileRoute("/direction/eleves")({
  head: () => ({ meta: [{ title: "Élèves — KMG École" }] }),
  component: StudentsPage,
});

const EMPTY: StudentInput = {
  last_name: "",
  post_name: "",
  first_name: "",
  sex: "",
  birth_date: "",
  matricule: "",
};
const NONE = "__none__";

function StudentsPage() {
  const ctx = useSchool();
  const students = useStudents(ctx);
  const enr = useEnrollments(ctx);
  const classes = useClasses(ctx);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const classOf = useMemo(() => {
    const m = new Map<string, { enrollmentId: string; classId: string }>();
    for (const e of enr.data ?? [])
      m.set(e.student_id, { enrollmentId: e.id, classId: e.class_id });
    return m;
  }, [enr.data]);
  const className = (id?: string) => classes.data?.find((c) => c.id === id)?.name;

  if (!ctx.yearId)
    return (
      <Page title="Élèves">
        <NoYear />
      </Page>
    );

  const rows = (students.data ?? []).filter((s) => {
    const cls = classOf.get(s.id)?.classId;
    if (filter === NONE ? cls : filter && cls !== filter) return false;
    return matchesSearch(`${studentName(s)} ${s.matricule ?? ""}`, search);
  });

  return (
    <Page
      title="Élèves"
      subtitle={`${enr.data?.length ?? "…"} inscrit(s) en ${ctx.yearLabel}`}
      actions={
        <Button size="sm" onClick={() => setAdding(!adding)}>
          <UserPlus /> Ajouter
        </Button>
      }
    >
      {adding ? <AddStudent onDone={() => setAdding(false)} /> : null}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)] gap-2">
        <Input
          type="search"
          placeholder="Rechercher un nom, un matricule…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <NSelect
          aria-label="Filtrer par classe"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">Toutes les classes</option>
          {(classes.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value={NONE}>Non inscrits</option>
        </NSelect>
      </div>
      {students.isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : rows.length === 0 ? (
        <Empty>
          {students.data?.length
            ? "Aucun élève ne correspond."
            : "Aucun élève. Ajoutez le premier."}
        </Empty>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card shadow-card">
          {rows.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setSelected(selected === s.id ? null : s.id)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{studentName(s)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {s.matricule ? `${s.matricule} · ` : ""}
                    {s.sex ?? ""}
                  </span>
                </span>
                <span className="text-sm text-muted-foreground">
                  {className(classOf.get(s.id)?.classId) ?? "—"}
                </span>
              </button>
              {selected === s.id ? (
                <StudentDetail
                  student={s}
                  enrollment={classOf.get(s.id) ?? null}
                  onClose={() => setSelected(null)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function StudentFields({ f, set }: { f: StudentInput; set: (f: StudentInput) => void }) {
  const up = (k: keyof StudentInput) => (e: { target: { value: string } }) =>
    set({ ...f, [k]: e.target.value });
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Nom">
        <Input
          required
          value={f.last_name}
          onChange={up("last_name")}
          autoCapitalize="characters"
        />
      </Field>
      <Field label="Post-nom">
        <Input value={f.post_name} onChange={up("post_name")} autoCapitalize="characters" />
      </Field>
      <Field label="Prénom">
        <Input value={f.first_name} onChange={up("first_name")} />
      </Field>
      <Field label="Sexe">
        <NSelect value={f.sex} onChange={up("sex")}>
          <option value="">—</option>
          <option value="M">Masculin</option>
          <option value="F">Féminin</option>
        </NSelect>
      </Field>
      <Field label="Date de naissance">
        <Input type="date" value={f.birth_date} onChange={up("birth_date")} />
      </Field>
      <Field label="Matricule">
        <Input value={f.matricule} onChange={up("matricule")} />
      </Field>
    </div>
  );
}

function AddStudent({ onDone }: { onDone: () => void }) {
  const ctx = useSchool();
  const classes = useClasses(ctx).data ?? [];
  const [f, setF] = useState(EMPTY);
  const [classId, setClassId] = useState("");
  const { run, busy } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(
      "Élève ajouté",
      async () => {
        const row = normalizeStudent(f);
        const { data } = await must(
          supabase
            .from("students")
            .insert({ ...row, school_id: ctx.schoolId })
            .select("id")
            .single(),
        );
        if (!classId || !data) return;
        const enr = await supabase
          .from("enrollments")
          .insert({
            school_id: ctx.schoolId,
            student_id: data.id,
            class_id: classId,
            year_id: ctx.yearId!,
          });
        if (enr.error) {
          // Keep the database consistent: no half-created student.
          await supabase.from("students").delete().eq("id", data.id);
          throw new Error(enr.error.message);
        }
      },
      ["students", "enrollments"],
    );
    if (ok) {
      setF(EMPTY);
      onDone();
    }
  }

  return (
    <Panel title="Nouvel élève">
      <form onSubmit={submit} className="space-y-3">
        <StudentFields f={f} set={setF} />
        <Field label={`Classe (${ctx.yearLabel})`}>
          <NSelect value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">— Pas encore inscrit —</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NSelect>
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            Enregistrer
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Annuler
          </Button>
        </div>
      </form>
    </Panel>
  );
}

type StudentRow = NonNullable<ReturnType<typeof useStudents>["data"]>[number];

async function historyCounts(studentId: string) {
  const enr = await must(supabase.from("enrollments").select("id").eq("student_id", studentId));
  const ids = (enr.data ?? []).map((e) => e.id);
  if (ids.length === 0) return { grades: 0, payments: 0 };
  const [g, p] = await Promise.all([
    must(
      supabase.from("grades").select("id", { count: "exact", head: true }).in("enrollment_id", ids),
    ),
    must(
      supabase
        .from("payments")
        .select("id", { count: "exact", head: true })
        .in("enrollment_id", ids),
    ),
  ]);
  return { grades: g.count ?? 0, payments: p.count ?? 0 };
}

async function enrollmentCounts(enrollmentId: string) {
  const [g, p] = await Promise.all([
    must(
      supabase
        .from("grades")
        .select("id", { count: "exact", head: true })
        .eq("enrollment_id", enrollmentId),
    ),
    must(
      supabase
        .from("payments")
        .select("id", { count: "exact", head: true })
        .eq("enrollment_id", enrollmentId),
    ),
  ]);
  return { grades: g.count ?? 0, payments: p.count ?? 0 };
}

function StudentDetail({
  student,
  enrollment,
  onClose,
}: {
  student: StudentRow;
  enrollment: { enrollmentId: string; classId: string } | null;
  onClose: () => void;
}) {
  const ctx = useSchool();
  const classes = useClasses(ctx).data ?? [];
  const parents = (useMembers(ctx).data ?? []).filter((m) => m.roles.includes("parent"));
  const links = (useParentLinks(ctx).data ?? []).filter((l) => l.student_id === student.id);
  const { run, busy } = useAction();
  const [f, setF] = useState<StudentInput>({
    last_name: student.last_name,
    post_name: student.post_name ?? "",
    first_name: student.first_name ?? "",
    sex: student.sex ?? "",
    birth_date: student.birth_date ?? "",
    matricule: student.matricule ?? "",
  });
  const [parentId, setParentId] = useState("");

  function save(e: FormEvent) {
    e.preventDefault();
    void run(
      "Fiche enregistrée",
      () => must(supabase.from("students").update(normalizeStudent(f)).eq("id", student.id)),
      ["students", "enrollments"],
    );
  }

  // Grades and payments belong to an enrolment's class: moving a student with history would orphan them.
  function changeClass(classId: string) {
    void run(
      classId ? "Classe mise à jour" : "Inscription retirée",
      async () => {
        if (enrollment) {
          const blocker = deleteBlocker(await enrollmentCounts(enrollment.enrollmentId));
          if (blocker)
            throw new Error(`Impossible : l'élève a déjà ${blocker} dans sa classe actuelle.`);
          if (classId)
            await must(
              supabase
                .from("enrollments")
                .update({ class_id: classId })
                .eq("id", enrollment.enrollmentId),
            );
          else await must(supabase.from("enrollments").delete().eq("id", enrollment.enrollmentId));
        } else if (classId) {
          await must(
            supabase
              .from("enrollments")
              .insert({
                school_id: ctx.schoolId,
                student_id: student.id,
                class_id: classId,
                year_id: ctx.yearId!,
              }),
          );
        }
      },
      ["enrollments"],
    );
  }

  function link() {
    if (!parentId) return;
    void run(
      "Parent lié",
      () =>
        must(
          supabase
            .from("parent_students")
            .insert({ school_id: ctx.schoolId, parent_id: parentId, student_id: student.id }),
        ),
      ["parent-links"],
    ).then((ok) => ok && setParentId(""));
  }

  function unlink(id: string) {
    void run("Lien retiré", () => must(supabase.from("parent_students").delete().eq("id", id)), [
      "parent-links",
    ]);
  }

  function remove() {
    if (!confirm(`Supprimer définitivement ${studentName(student)} ?`)) return;
    void run(
      "Élève supprimé",
      async () => {
        const blocker = deleteBlocker(await historyCounts(student.id));
        if (blocker) throw new Error(`Suppression impossible : ${blocker}.`);
        await must(supabase.from("students").delete().eq("id", student.id));
      },
      ["students", "enrollments", "parent-links"],
    ).then((ok) => ok && onClose());
  }

  const linkedIds = new Set(links.map((l) => l.parent_id));
  return (
    <div className="space-y-4 border-t border-border bg-muted/30 px-4 py-4">
      <form onSubmit={save} className="space-y-3">
        <StudentFields f={f} set={setF} />
        <Button type="submit" size="sm" disabled={busy}>
          Enregistrer la fiche
        </Button>
      </form>

      <Field label={`Classe (${ctx.yearLabel})`}>
        <NSelect
          value={enrollment?.classId ?? ""}
          disabled={busy}
          onChange={(e) => changeClass(e.target.value)}
        >
          <option value="">— Non inscrit —</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NSelect>
      </Field>

      <div className="space-y-2">
        <div className="text-sm font-medium">Parents</div>
        {links.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun parent lié.</p>
        ) : null}
        <ul className="flex flex-wrap gap-2">
          {links.map((l) => (
            <li
              key={l.id}
              className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 text-sm shadow-sm"
            >
              {parents.find((p) => p.user_id === l.parent_id)?.full_name ?? "Parent"}
              <button type="button" aria-label="Retirer ce parent" onClick={() => unlink(l.id)}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <NSelect
            aria-label="Parent à lier"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">— Choisir un parent —</option>
            {parents
              .filter((p) => !linkedIds.has(p.user_id))
              .map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.full_name}
                  {p.login ? ` (${p.login})` : ""}
                </option>
              ))}
          </NSelect>
          <Button type="button" variant="secondary" disabled={!parentId || busy} onClick={link}>
            Lier
          </Button>
        </div>
        {parents.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Créez d'abord le compte du parent dans l'onglet Comptes.
          </p>
        ) : null}
      </div>

      <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={remove}>
        Supprimer l'élève
      </Button>
    </div>
  );
}
