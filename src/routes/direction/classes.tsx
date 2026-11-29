import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Empty, NoYear, NSelect, Page, Panel } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { must, useAction } from "@/hooks/use-action";
import {
  useAssignments,
  useClasses,
  useEnrollments,
  useMembers,
  useSubjects,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

// Niveaux du système scolaire congolais ; la section sert surtout aux Humanités.
const LEVELS = ["Maternelle", "Primaire", "Éducation de base", "Humanités"] as const;

function classLabel(c: { level: string | null; section: string | null }) {
  return [c.level, c.section].filter(Boolean).join(" · ");
}

export const Route = createFileRoute("/direction/classes")({
  head: () => ({ meta: [{ title: "Classes — KMG École" }] }),
  component: ClassesPage,
});

function ClassesPage() {
  const ctx = useSchool();
  const classes = useClasses(ctx);
  const enr = useEnrollments(ctx);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [section, setSection] = useState("");
  const { run, busy } = useAction();

  if (!ctx.yearId)
    return (
      <Page title="Classes">
        <NoYear />
      </Page>
    );

  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(
      `Classe ${name.trim()} ajoutée`,
      () =>
        must(
          supabase.from("classes").insert({
            school_id: ctx.schoolId,
            year_id: ctx.yearId!,
            name: name.trim(),
            level: level || null,
            section: section.trim() || null,
          }),
        ),
      ["classes"],
    );
    if (ok) {
      setName("");
      setSection("");
    }
  }

  const list = classes.data ?? [];
  return (
    <Page title="Classes" subtitle={`Année ${ctx.yearLabel}`}>
      <Panel>
        <form onSubmit={add} className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input
              required
              minLength={1}
              placeholder="Nouvelle classe (ex. 1re A, 3e Scientifique)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              Ajouter
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <NSelect aria-label="Niveau" value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">Niveau (facultatif)</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </NSelect>
            <Input
              aria-label="Section"
              placeholder="Section (facultatif)"
              value={section}
              onChange={(e) => setSection(e.target.value)}
            />
          </div>
        </form>
      </Panel>
      {classes.isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : list.length === 0 ? (
        <Empty>Aucune classe. Ajoutez la première ci-dessus.</Empty>
      ) : (
        <div className="space-y-2">
          {list.map((c) => {
            const count = (enr.data ?? []).filter((e) => e.class_id === c.id).length;
            const isOpen = open === c.id;
            return (
              <section key={c.id} className="rounded-xl border border-border bg-card shadow-card">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : c.id)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{c.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[classLabel(c), `${count} élève(s)`].filter(Boolean).join(" — ")}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn("size-5 transition-transform", isOpen && "rotate-180")}
                  />
                </button>
                {isOpen ? (
                  <ClassDetail
                    classId={c.id}
                    className={c.name}
                    level={c.level}
                    section={c.section}
                    studentCount={count}
                  />
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}

function ClassDetail({
  classId,
  className,
  level,
  section,
  studentCount,
}: {
  classId: string;
  className: string;
  level: string | null;
  section: string | null;
  studentCount: number;
}) {
  const ctx = useSchool();
  const subjects = (useSubjects(ctx).data ?? []).filter((s) => s.class_id === classId);
  const assignments = useAssignments(ctx).data ?? [];
  const teachers = (useMembers(ctx).data ?? []).filter((m) => m.roles.includes("enseignant"));
  const { run, busy } = useAction();
  const [subject, setSubject] = useState({ name: "", max: "10" });

  async function addSubject(e: FormEvent) {
    e.preventDefault();
    const max = Number(subject.max);
    const ok = await run(
      "Cours ajouté",
      () =>
        must(
          supabase.from("subjects").insert({
            school_id: ctx.schoolId,
            class_id: classId,
            name: subject.name.trim(),
            max_points: max,
          }),
        ),
      ["subjects"],
    );
    if (ok) setSubject({ name: "", max: subject.max });
  }

  // One teacher per course: replace any previous assignment.
  function assign(subjectId: string, teacherId: string) {
    return run(
      teacherId ? "Enseignant affecté" : "Affectation retirée",
      async () => {
        await must(supabase.from("teacher_assignments").delete().eq("subject_id", subjectId));
        if (teacherId)
          await must(
            supabase.from("teacher_assignments").insert({
              school_id: ctx.schoolId,
              teacher_id: teacherId,
              class_id: classId,
              subject_id: subjectId,
            }),
          );
      },
      ["assignments"],
    );
  }

  function setMax(subjectId: string, max: number) {
    if (!Number.isInteger(max) || max <= 0) return;
    void run(
      "Maximum modifié",
      () => must(supabase.from("subjects").update({ max_points: max }).eq("id", subjectId)),
      ["subjects"],
    );
  }

  function removeSubject(id: string, name: string) {
    if (!confirm(`Supprimer le cours « ${name} » ? Toutes ses notes seront aussi supprimées.`))
      return;
    void run("Cours supprimé", () => must(supabase.from("subjects").delete().eq("id", id)), [
      "subjects",
      "assignments",
    ]);
  }

  function removeClass() {
    if (studentCount > 0) {
      alert("Cette classe a des élèves inscrits. Changez-les de classe avant de la supprimer.");
      return;
    }
    if (!confirm(`Supprimer la classe ${className} et ses cours ?`)) return;
    void run("Classe supprimée", () => must(supabase.from("classes").delete().eq("id", classId)), [
      "classes",
      "subjects",
    ]);
  }

  function setLevelSection(patch: { level?: string | null; section?: string | null }) {
    void run(
      "Classe modifiée",
      () => must(supabase.from("classes").update(patch).eq("id", classId)),
      ["classes"],
    );
  }

  function rename() {
    const n = prompt("Nouveau nom de la classe", className)?.trim();
    if (!n || n === className) return;
    void run(
      "Classe renommée",
      () => must(supabase.from("classes").update({ name: n }).eq("id", classId)),
      ["classes"],
    );
  }

  return (
    <div className="space-y-3 border-t border-border p-4">
      <div className="grid grid-cols-2 gap-2">
        <NSelect
          aria-label={`Niveau de ${className}`}
          value={level ?? ""}
          disabled={busy}
          onChange={(e) => setLevelSection({ level: e.target.value || null })}
        >
          <option value="">— Niveau —</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </NSelect>
        <Input
          key={section ?? ""}
          aria-label={`Section de ${className}`}
          placeholder="Section"
          defaultValue={section ?? ""}
          onBlur={(e) => {
            const v = e.target.value.trim() || null;
            if (v !== section) setLevelSection({ section: v });
          }}
        />
      </div>
      <div className="text-sm font-semibold">Cours ({subjects.length})</div>
      {subjects.length === 0 ? <Empty>Aucun cours dans cette classe.</Empty> : null}
      <ul className="space-y-2">
        {subjects.map((s) => {
          const current = assignments.find((a) => a.subject_id === s.id)?.teacher_id ?? "";
          return (
            <li key={s.id} className="space-y-2 rounded-lg border border-border p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
                <span className="truncate font-medium">{s.name}</span>
                <label className="flex items-center gap-1 text-xs text-muted-foreground">
                  Max
                  <Input
                    aria-label={`Maximum ${s.name}`}
                    type="number"
                    min={1}
                    inputMode="numeric"
                    defaultValue={s.max_points}
                    onBlur={(e) =>
                      Number(e.target.value) !== s.max_points &&
                      setMax(s.id, Number(e.target.value))
                    }
                    className="h-8 w-16"
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Supprimer ${s.name}`}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                  onClick={() => removeSubject(s.id, s.name)}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <NSelect
                aria-label={`Enseignant de ${s.name}`}
                value={current}
                disabled={busy}
                onChange={(e) => void assign(s.id, e.target.value)}
              >
                <option value="">— Aucun enseignant —</option>
                {teachers.map((t) => (
                  <option key={t.user_id} value={t.user_id}>
                    {t.full_name}
                  </option>
                ))}
              </NSelect>
            </li>
          );
        })}
      </ul>
      {teachers.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Créez les comptes enseignants dans l'onglet Comptes pour les affecter.
        </p>
      ) : null}
      <form onSubmit={addSubject} className="grid grid-cols-[minmax(0,1fr)_4.5rem_auto] gap-2">
        <Input
          required
          placeholder="Nouveau cours"
          value={subject.name}
          onChange={(e) => setSubject({ ...subject, name: e.target.value })}
        />
        <Input
          required
          aria-label="Maximum par période"
          type="number"
          min={1}
          inputMode="numeric"
          value={subject.max}
          onChange={(e) => setSubject({ ...subject, max: e.target.value })}
        />
        <Button type="submit" variant="secondary" disabled={busy}>
          +
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Maximum par période ; l'examen compte le double.
      </p>
      <div className="flex gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" onClick={rename}>
          Renommer
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive"
          onClick={removeClass}
        >
          Supprimer la classe
        </Button>
      </div>
    </div>
  );
}
