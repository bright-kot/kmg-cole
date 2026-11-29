import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bell, FileDown } from "lucide-react";
import { useState } from "react";
import { Empty, NoYear, NSelect, Page, Panel } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { must, useAction } from "@/hooks/use-action";
import {
  studentName,
  useClasses,
  useEnrollments,
  useFees,
  useGrades,
  usePayments,
  useReminders,
  useSubjects,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { balanceFor, formatMoney, formatRemaining, remainingAfter } from "@/lib/fees";
import { classResults, placesFor, SCOPES, subjectScore, type Scope } from "@/lib/grades";
import { downloadBulletin, downloadReceipt } from "@/lib/pdf";
import { cn } from "@/lib/utils";

type Tab = "notes" | "frais" | "rappels";
const TABS: { key: Tab; label: string }[] = [
  { key: "notes", label: "Notes" },
  { key: "frais", label: "Frais" },
  { key: "rappels", label: "Rappels" },
];

export const Route = createFileRoute("/parent/enfant/$studentId")({
  head: () => ({ meta: [{ title: "Mon enfant — KMG École" }] }),
  validateSearch: (s: Record<string, unknown>): { tab: Tab } => ({
    tab: TABS.some((t) => t.key === s["tab"]) ? (s["tab"] as Tab) : "notes",
  }),
  component: ChildPage,
});

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

function ChildPage() {
  const { studentId } = Route.useParams();
  const { tab } = Route.useSearch();
  const ctx = useSchool();
  const enrollments = useEnrollments(ctx);
  const classes = useClasses(ctx).data ?? [];
  const reminders = (useReminders(ctx).data ?? []).filter((r) => r.student_id === studentId);
  const enr = (enrollments.data ?? []).find((e) => e.student_id === studentId);
  const unread = reminders.filter((r) => !r.read_at).length;

  if (!ctx.yearId)
    return (
      <Page title="Mon enfant">
        <NoYear />
      </Page>
    );
  if (enrollments.isLoading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (!enr)
    return (
      <Page title="Mon enfant">
        <Empty>Cet enfant n'est pas inscrit cette année, ou n'est pas lié à votre compte.</Empty>
      </Page>
    );

  const className = classes.find((c) => c.id === enr.class_id)?.name ?? "";
  const name = studentName(enr.students);

  return (
    <Page
      title={name}
      subtitle={`${className} — ${ctx.yearLabel}`}
      actions={
        <Link
          to="/parent"
          className="inline-flex items-center gap-1 text-sm font-medium text-primary"
        >
          <ArrowLeft className="size-4" /> Mes enfants
        </Link>
      }
    >
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            role="tab"
            aria-selected={t.key === tab}
            to="/parent/enfant/$studentId"
            params={{ studentId }}
            search={{ tab: t.key }}
            replace
            className={cn(
              "rounded-md py-2 text-center text-sm font-semibold text-muted-foreground",
              t.key === tab && "bg-card text-primary shadow-sm",
            )}
          >
            {t.label}
            {t.key === "rappels" && unread > 0 ? (
              <span className="ml-1 rounded-full bg-destructive px-1.5 text-xs text-white">
                {unread}
              </span>
            ) : null}
          </Link>
        ))}
      </div>
      {tab === "notes" ? (
        <Grades enrollmentId={enr.id} classId={enr.class_id} className={className} name={name} />
      ) : tab === "frais" ? (
        <Fees enrollmentId={enr.id} classId={enr.class_id} className={className} name={name} />
      ) : (
        <Reminders list={reminders} />
      )}
    </Page>
  );
}

function Grades({
  enrollmentId,
  classId,
  className,
  name,
}: {
  enrollmentId: string;
  classId: string;
  className: string;
  name: string;
}) {
  const ctx = useSchool();
  const subjects = (useSubjects(ctx).data ?? []).filter((s) => s.class_id === classId);
  const classmates = (useEnrollments(ctx).data ?? [])
    .filter((e) => e.class_id === classId)
    .map((e) => e.id);
  const grades = useGrades(
    `class:${classId}`,
    subjects.map((s) => s.id),
  );
  const [scope, setScope] = useState<Scope>("P1");
  const list = grades.data ?? [];
  const me = classResults(classmates, subjects, list, scope).find(
    (r) => r.enrollmentId === enrollmentId,
  );
  const ranked = classResults(classmates, subjects, list, scope).filter((r) => r.rank !== null);

  function bulletin() {
    void downloadBulletin({
      schoolName: ctx.schoolName,
      yearLabel: ctx.yearLabel ?? "",
      className,
      studentName: name,
      enrollmentId,
      subjects,
      grades: list,
      places: placesFor(enrollmentId, classmates, subjects, list),
    });
  }

  return (
    <>
      <NSelect
        aria-label="Période"
        value={scope}
        onChange={(e) => setScope(e.target.value as Scope)}
      >
        {SCOPES.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </NSelect>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-card p-3 shadow-card">
          <div className="text-xs text-muted-foreground">Pourcentage</div>
          <div className="mt-1 font-display text-lg font-extrabold">
            {me?.percent !== null && me?.percent !== undefined ? `${me.percent} %` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3 shadow-card">
          <div className="text-xs text-muted-foreground">Place</div>
          <div className="mt-1 font-display text-lg font-extrabold">
            {me?.rank ? `${me.rank}e sur ${ranked.length}` : "—"}
          </div>
        </div>
      </div>
      <Panel title="Notes par cours">
        {grades.isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : subjects.length === 0 ? (
          <Empty>Aucun cours pour cette classe.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {subjects.map((s) => {
              const sc = subjectScore(enrollmentId, s, list, scope);
              return (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2 text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="font-semibold tabular-nums">
                    {sc ? `${sc.obtained}/${sc.max}` : "—"}
                  </span>
                </li>
              );
            })}
            {me && me.max > 0 ? (
              <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2 text-sm font-bold">
                <span>Total</span>
                <span className="tabular-nums">
                  {me.obtained}/{me.max}
                </span>
              </li>
            ) : null}
          </ul>
        )}
      </Panel>
      <Button className="w-full" variant="outline" onClick={bulletin} disabled={grades.isLoading}>
        <FileDown /> Télécharger le bulletin (PDF)
      </Button>
      <p className="text-xs text-muted-foreground">
        « — » : note pas encore saisie par l'enseignant.
      </p>
    </>
  );
}

function Fees({
  enrollmentId,
  classId,
  className,
  name,
}: {
  enrollmentId: string;
  classId: string;
  className: string;
  name: string;
}) {
  const ctx = useSchool();
  const fees = useFees(ctx).data ?? [];
  const payments = (usePayments(ctx).data ?? []).filter((p) => p.enrollment_id === enrollmentId);
  const balance = balanceFor(enrollmentId, classId, fees, payments);
  const sorted = [...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at));

  function receipt(p: (typeof payments)[number]) {
    const fee = fees.find((f) => f.id === p.fee_item_id);
    if (!fee || !p.receipt_no) return;
    void downloadReceipt({
      schoolName: ctx.schoolName,
      receiptNo: p.receipt_no,
      date: day(p.paid_at),
      studentName: name,
      className,
      feeLabel: `${fee.label} — tranche ${fee.tranche}`,
      amount: p.amount,
      currency: p.currency,
      method: p.method,
      remaining: remainingAfter(p, payments, fee),
    });
  }

  return (
    <>
      <div
        className={cn(
          "rounded-xl border p-3 shadow-card",
          balance.hasDebt ? "border-destructive bg-card" : "border-border bg-card",
        )}
      >
        <div className="text-xs text-muted-foreground">Reste à payer</div>
        <div
          className={cn(
            "mt-1 font-display text-lg font-extrabold",
            balance.hasDebt ? "text-destructive" : "text-success",
          )}
        >
          {balance.hasDebt ? formatRemaining(balance.totals) : "Tout est payé"}
        </div>
      </div>
      <Panel title="Frais de l'année">
        {balance.lines.length === 0 ? (
          <Empty>L'école n'a pas encore défini les frais de cette classe.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {balance.lines.map((l) => (
              <li key={l.fee.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {l.fee.label} — tranche {l.fee.tranche}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Payé {formatMoney(l.paid, l.fee.currency)} sur{" "}
                    {formatMoney(l.fee.amount, l.fee.currency)}
                    {"due_date" in l.fee && l.fee.due_date
                      ? ` · avant le ${day(String(l.fee.due_date))}`
                      : ""}
                  </span>
                </span>
                <span
                  className={cn(
                    "self-center text-sm font-semibold",
                    l.remaining > 0 ? "text-destructive" : "text-success",
                  )}
                >
                  {l.remaining > 0 ? formatMoney(l.remaining, l.fee.currency) : "Soldé"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Paiements et reçus">
        {sorted.length === 0 ? (
          <Empty>Aucun paiement enregistré.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {sorted.map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2"
              >
                <span className={cn("min-w-0", p.cancelled_at && "line-through opacity-60")}>
                  <span className="block text-sm font-medium">
                    {formatMoney(p.amount, p.currency)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {day(p.paid_at)} · {p.receipt_no}
                  </span>
                </span>
                {p.cancelled_at ? (
                  <span className="text-xs font-semibold text-destructive">Annulé</span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => receipt(p)}>
                    <FileDown /> Reçu
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function Reminders({
  list,
}: {
  list: { id: string; message: string; sent_at: string; read_at: string | null }[];
}) {
  const { run, busy } = useAction();
  function markRead(id: string) {
    void run(
      "",
      () =>
        must(supabase.from("reminders").update({ read_at: new Date().toISOString() }).eq("id", id)),
      ["reminders"],
    );
  }
  return (
    <Panel title="Messages de l'école">
      {list.length === 0 ? (
        <Empty>Aucun rappel de l'école.</Empty>
      ) : (
        <ul className="space-y-2">
          {list.map((r) => (
            <li
              key={r.id}
              className={cn(
                "rounded-lg border p-3",
                r.read_at ? "border-border" : "border-primary bg-primary/5",
              )}
            >
              <p className="flex items-start gap-2 text-sm">
                <Bell className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{r.message}</span>
              </p>
              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="text-xs text-muted-foreground">Reçu le {day(r.sent_at)}</span>
                {r.read_at ? (
                  <span className="text-xs text-muted-foreground">Lu</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => markRead(r.id)}
                  >
                    Marquer comme lu
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
