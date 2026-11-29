import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Empty, Field, Page, Panel, Stat } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { must, useAction } from "@/hooks/use-action";
import {
  useClasses,
  useEnrollments,
  useFees,
  usePayments,
  useYears,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { activePayments, formatMoney } from "@/lib/fees";

export const Route = createFileRoute("/direction/")({
  head: () => ({ meta: [{ title: "Direction — KMG École" }] }),
  component: DirectionHome,
});

function DirectionHome() {
  const ctx = useSchool();
  if (!ctx.yearId) return <CreateYear />;
  return <Overview />;
}

function Overview() {
  const ctx = useSchool();
  const classes = useClasses(ctx);
  const enr = useEnrollments(ctx);
  const fees = useFees(ctx);
  const pays = usePayments(ctx);
  const enrIds = new Set((enr.data ?? []).map((e) => e.id));
  const byCurrency = new Map<string, number>();
  for (const p of activePayments(pays.data ?? [])) {
    if (!enrIds.has(p.enrollment_id)) continue;
    byCurrency.set(p.currency, (byCurrency.get(p.currency) ?? 0) + p.amount);
  }
  const collected = [...byCurrency].map(([c, a]) => formatMoney(a, c)).join(" · ") || "—";

  return (
    <Page title="Accueil" subtitle={`Année ${ctx.yearLabel}`}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Élèves inscrits" value={enr.data?.length ?? "…"} />
        <Stat label="Classes" value={classes.data?.length ?? "…"} />
        <Stat label="Frais définis" value={fees.data?.length ?? "…"} />
        <Stat label="Encaissé" value={collected} tone="success" />
      </div>
      <Panel title="Pour commencer">
        {classes.data && classes.data.length === 0 ? (
          <Empty>
            Aucune classe pour cette année. Commencez par l'onglet Classes, puis Comptes et Élèves.
          </Empty>
        ) : (
          <p className="text-sm text-muted-foreground">
            Classes et cours, comptes enseignants et parents, élèves et inscriptions : tout se gère
            dans les onglets.
          </p>
        )}
      </Panel>
      <Years />
    </Page>
  );
}

function Years() {
  const ctx = useSchool();
  const router = useRouter();
  const years = useYears(ctx).data ?? [];
  const { run, busy } = useAction();
  const [label, setLabel] = useState("");

  // Only one active year: deactivate the others first.
  async function activate(id: string, l: string) {
    if (!confirm(`Passer à l'année ${l} ? Tous les écrans afficheront cette année.`)) return;
    const ok = await run(
      `Année ${l} active`,
      async () => {
        await must(
          supabase
            .from("academic_years")
            .update({ is_active: false })
            .eq("school_id", ctx.schoolId)
            .neq("id", id),
        );
        await must(supabase.from("academic_years").update({ is_active: true }).eq("id", id));
      },
      ["years"],
    );
    if (ok) await router.invalidate();
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(
      `Année ${label} créée`,
      () =>
        must(
          supabase
            .from("academic_years")
            .insert({ school_id: ctx.schoolId, label: label.trim(), is_active: false }),
        ),
      ["years"],
    );
    if (ok) setLabel("");
  }

  return (
    <Panel title="Années scolaires">
      <ul className="divide-y divide-border">
        {years.map((y) => (
          <li key={y.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
            <span className="font-medium">{y.label}</span>
            {y.id === ctx.yearId ? (
              <span className="text-xs font-semibold text-success">Active</span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void activate(y.id, y.label)}
              >
                Activer
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Input
          required
          pattern="\d{4}-\d{4}"
          placeholder="Préparer l'année suivante (2027-2028)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={busy}>
          Créer
        </Button>
      </form>
    </Panel>
  );
}

function CreateYear() {
  const ctx = useSchool();
  const router = useRouter();
  const now = new Date();
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  const [label, setLabel] = useState(`${start}-${start + 1}`);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase
        .from("academic_years")
        .insert({ school_id: ctx.schoolId, label: label.trim(), is_active: true });
      if (error) {
        toast.error(
          /fetch|network/i.test(error.message)
            ? "Connexion requise pour créer l'année."
            : "Création impossible.",
        );
        return;
      }
      toast.success(`Année ${label} créée`);
      await router.invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="Bienvenue" subtitle={ctx.schoolName}>
      <Panel title="Créer l'année scolaire">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Année scolaire" hint="Format : 2026-2027">
            <Input
              required
              pattern="\d{4}-\d{4}"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </Field>
          <Button type="submit" className="h-11 w-full sm:w-auto" disabled={busy}>
            {busy ? "Création…" : "Créer et activer"}
          </Button>
        </form>
      </Panel>
    </Page>
  );
}
