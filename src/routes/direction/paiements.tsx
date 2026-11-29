import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, Clock, FileDown, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Empty, Field, NoYear, NSelect, Page, Panel, Stat } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { must, useAction } from "@/hooks/use-action";
import {
  studentName,
  useClasses,
  useEnrollments,
  useFees,
  useParentLinks,
  usePayments,
  useReminders,
  type EnrollmentRow,
} from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { useSync } from "@/hooks/use-sync";
import { supabase } from "@/integrations/supabase/client";
import { matchesSearch } from "@/lib/admin";
import {
  activePayments,
  balanceFor,
  CURRENCIES,
  debtors,
  formatMoney,
  formatRemaining,
  parseAmount,
  PAYMENT_METHODS,
  paymentOp,
  reminderMessage,
  withPendingPayments,
  type FeeItemLite,
  type PaymentView,
} from "@/lib/fees";
import { enqueue, onSynced } from "@/lib/offline";
import { downloadReceipt } from "@/lib/pdf";
import { cn } from "@/lib/utils";

type Tab = "encaisser" | "impayes" | "frais";
const TABS: { key: Tab; label: string }[] = [
  { key: "encaisser", label: "Encaisser" },
  { key: "impayes", label: "Impayés" },
  { key: "frais", label: "Frais" },
];

export const Route = createFileRoute("/direction/paiements")({
  head: () => ({ meta: [{ title: "Paiements — KMG École" }] }),
  validateSearch: (s: Record<string, unknown>): { tab: Tab } => ({
    tab: TABS.some((t) => t.key === s["tab"]) ? (s["tab"] as Tab) : "encaisser",
  }),
  component: PaymentsPage,
});

const feeName = (f: Pick<FeeItemLite, "label" | "tranche">) => `${f.label} — tranche ${f.tranche}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

/** Payments of the year (server + waiting on this phone), refreshed when the phone has sent them. */
function useYearPayments() {
  const ctx = useSchool();
  const qc = useQueryClient();
  const sync = useSync();
  const pays = usePayments(ctx);
  useEffect(
    () =>
      onSynced((ops) => {
        if (ops.some((o) => o.table === "payments"))
          void qc.invalidateQueries({ queryKey: ["payments"] });
        if (ops.some((o) => o.table === "reminders"))
          void qc.invalidateQueries({ queryKey: ["reminders"] });
      }),
    [qc],
  );
  const merged = useMemo(
    () => withPendingPayments((pays.data ?? []) as PaymentView[], sync.pending),
    [pays.data, sync.pending],
  );
  return { list: merged, isLoading: pays.isLoading, pending: sync.pending };
}

function PaymentsPage() {
  const ctx = useSchool();
  const { tab } = Route.useSearch();
  if (!ctx.yearId)
    return (
      <Page title="Paiements">
        <NoYear />
      </Page>
    );
  return (
    <Page title="Paiements" subtitle={`Année ${ctx.yearLabel}`}>
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            role="tab"
            aria-selected={t.key === tab}
            to="/direction/paiements"
            search={{ tab: t.key }}
            replace
            className={cn(
              "rounded-md py-2 text-center text-sm font-semibold text-muted-foreground",
              t.key === tab && "bg-card text-primary shadow-sm",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {tab === "encaisser" ? <Collect /> : tab === "impayes" ? <Unpaid /> : <Fees />}
    </Page>
  );
}

/* ------------------------------------------------------------------ Encaisser */

function Collect() {
  const ctx = useSchool();
  const enr = useEnrollments(ctx).data ?? [];
  const classes = useClasses(ctx).data ?? [];
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? "";
  const matches = query.trim()
    ? enr
        .filter((e) =>
          matchesSearch(
            `${studentName(e.students)} ${e.students?.matricule ?? ""} ${className(e.class_id)}`,
            query,
          ),
        )
        .slice(0, 8)
    : [];
  const selected = enr.find((e) => e.id === picked);

  return (
    <>
      <Panel>
        <Input
          type="search"
          aria-label="Chercher un élève"
          placeholder="Chercher un élève (nom, matricule, classe)"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPicked(null);
          }}
        />
        {matches.length > 0 && !selected ? (
          <ul className="mt-2 divide-y divide-border">
            {matches.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 py-2 text-left"
                  onClick={() => setPicked(e.id)}
                >
                  <span className="truncate font-medium">{studentName(e.students)}</span>
                  <span className="text-sm text-muted-foreground">{className(e.class_id)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : query.trim() && !selected ? (
          <p className="mt-2 text-sm text-muted-foreground">Aucun élève inscrit ne correspond.</p>
        ) : null}
      </Panel>
      {selected ? (
        <StudentAccount enrollment={selected} className={className(selected.class_id)} />
      ) : (
        <RecentPayments />
      )}
    </>
  );
}

function StudentAccount({
  enrollment,
  className,
}: {
  enrollment: EnrollmentRow;
  className: string;
}) {
  const ctx = useSchool();
  const fees = useFees(ctx).data ?? [];
  const { list } = useYearPayments();
  const mine = list.filter((p) => p.enrollment_id === enrollment.id);
  const balance = balanceFor(enrollment.id, enrollment.class_id, fees, mine);
  const [paying, setPaying] = useState<string | null>(null);
  const name = studentName(enrollment.students);

  return (
    <>
      <Panel
        title={name}
        right={<span className="text-sm text-muted-foreground">{className}</span>}
      >
        {balance.lines.length === 0 ? (
          <Empty>Aucun frais défini pour cette classe. Ajoutez-les dans l'onglet « Frais ».</Empty>
        ) : (
          <ul className="space-y-2">
            {balance.lines.map((l) => (
              <li key={l.fee.id} className="rounded-lg border border-border p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{feeName(l.fee)}</span>
                    <span className="text-xs text-muted-foreground">
                      Payé {formatMoney(l.paid, l.fee.currency)} sur{" "}
                      {formatMoney(l.fee.amount, l.fee.currency)}
                    </span>
                  </span>
                  {l.remaining > 0 ? (
                    <Button
                      size="sm"
                      variant={paying === l.fee.id ? "outline" : "default"}
                      onClick={() => setPaying(paying === l.fee.id ? null : l.fee.id)}
                    >
                      {paying === l.fee.id ? "Fermer" : "Encaisser"}
                    </Button>
                  ) : (
                    <span className="text-sm font-semibold text-success">Soldé</span>
                  )}
                </div>
                {l.remaining > 0 ? (
                  <p className="mt-1 text-sm font-semibold text-destructive">
                    Reste {formatMoney(l.remaining, l.fee.currency)}
                  </p>
                ) : null}
                {paying === l.fee.id ? (
                  <PayForm
                    fee={l.fee}
                    remaining={l.remaining}
                    onDone={(amount) => {
                      setPaying(null);
                      void enqueue(
                        paymentOp({
                          id: crypto.randomUUID(),
                          schoolId: ctx.schoolId,
                          enrollmentId: enrollment.id,
                          feeItemId: l.fee.id,
                          amount: amount.value,
                          currency: l.fee.currency,
                          method: amount.method,
                          note: amount.note,
                          studentName: name,
                          at: Date.now(),
                        }),
                      ).then(() =>
                        toast.success(
                          navigator.onLine
                            ? "Paiement enregistré. Le reçu est disponible plus bas."
                            : "Paiement gardé sur ce téléphone : il sera envoyé dès qu'il y aura internet.",
                        ),
                      );
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {balance.hasDebt ? (
          <p className="mt-3 text-sm">
            Total restant : <strong>{formatRemaining(balance.totals)}</strong>
          </p>
        ) : null}
      </Panel>
      <History payments={mine} fees={fees} studentName={name} className={className} />
    </>
  );
}

function PayForm({
  fee,
  remaining,
  onDone,
}: {
  fee: FeeItemLite;
  remaining: number;
  onDone: (p: { value: number; method: string; note: string }) => void;
}) {
  const [amount, setAmount] = useState(String(remaining));
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = parseAmount(amount);
    if (v === null) return setError("Montant invalide.");
    if (v > remaining)
      return setError(`Le reste à payer est ${formatMoney(remaining, fee.currency)}.`);
    setError(null);
    onDone({ value: v, method, note });
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 border-t border-border pt-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label={`Montant (${fee.currency === "USD" ? "$" : "FC"})`}>
          <Input
            required
            inputMode="decimal"
            value={amount}
            aria-invalid={!!error}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Mode">
          <NSelect value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </NSelect>
        </Field>
      </div>
      <Input
        aria-label="Remarque"
        placeholder="Remarque (facultatif)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" className="w-full">
        Enregistrer le paiement
      </Button>
    </form>
  );
}

function History({
  payments,
  fees,
  studentName: name,
  className,
}: {
  payments: PaymentView[];
  fees: FeeItemLite[];
  studentName: string;
  className: string;
}) {
  const ctx = useSchool();
  const { run, busy } = useAction();
  const sorted = [...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at));

  function receipt(p: PaymentView) {
    const fee = fees.find((f) => f.id === p.fee_item_id);
    if (!fee || !p.receipt_no) return;
    // What remained on this fee right after this payment.
    const paidUpTo = activePayments(payments)
      .filter((x) => x.fee_item_id === fee.id && x.paid_at <= p.paid_at)
      .reduce((t, x) => t + Number(x.amount), 0);
    void downloadReceipt({
      schoolName: ctx.schoolName,
      receiptNo: p.receipt_no,
      date: day(p.paid_at),
      studentName: name,
      className,
      feeLabel: feeName(fee),
      amount: Number(p.amount),
      currency: p.currency,
      method: p.method,
      remaining: Math.max(0, Math.round((Number(fee.amount) - paidUpTo) * 100) / 100),
    });
  }

  function cancel(p: PaymentView) {
    const reason = prompt(
      `Annuler le reçu ${p.receipt_no} (${formatMoney(p.amount, p.currency)}) ?\nÉcrivez le motif :`,
    )?.trim();
    if (!reason) return;
    void run(
      "Paiement annulé",
      () =>
        must(
          supabase
            .from("payments")
            .update({ cancelled_at: new Date().toISOString(), cancel_reason: reason })
            .eq("id", p.id),
        ),
      ["payments"],
    );
  }

  return (
    <Panel title="Historique des paiements">
      {sorted.length === 0 ? (
        <Empty>Aucun paiement pour cet élève.</Empty>
      ) : (
        <ul className="divide-y divide-border">
          {sorted.map((p) => {
            const fee = fees.find((f) => f.id === p.fee_item_id);
            return (
              <li key={p.id} className="space-y-1 py-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <span className={cn("min-w-0", p.cancelled_at && "line-through opacity-60")}>
                    <span className="block truncate text-sm font-medium">
                      {formatMoney(p.amount, p.currency)} — {fee ? feeName(fee) : "Frais"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {day(p.paid_at)} · {p.method} · {p.receipt_no ?? "reçu à venir"}
                    </span>
                  </span>
                  {p.pending ? (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="size-3" /> Pas encore envoyé
                    </span>
                  ) : p.cancelled_at ? (
                    <span className="text-xs font-semibold text-destructive">Annulé</span>
                  ) : (
                    <span className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => receipt(p)}>
                        <FileDown /> Reçu
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Annuler le reçu ${p.receipt_no}`}
                        className="text-destructive"
                        onClick={() => cancel(p)}
                      >
                        <X />
                      </Button>
                    </span>
                  )}
                </div>
                {p.cancelled_at ? (
                  <p className="text-xs text-muted-foreground">Motif : {p.cancel_reason}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function RecentPayments() {
  const ctx = useSchool();
  const enr = useEnrollments(ctx).data ?? [];
  const { list, isLoading } = useYearPayments();
  const today = new Date().toDateString();
  const todays = activePayments(list).filter((p) => new Date(p.paid_at).toDateString() === today);
  const total = CURRENCIES.map(
    (c) =>
      [
        c,
        todays.filter((p) => p.currency === c).reduce((t, p) => t + Number(p.amount), 0),
      ] as const,
  ).filter(([, v]) => v > 0);
  const name = (id: string) => studentName(enr.find((e) => e.id === id)?.students);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Paiements du jour" value={todays.length} />
        <Stat
          label="Encaissé aujourd'hui"
          tone="success"
          value={total.map(([c, v]) => formatMoney(v, c)).join(" · ") || "—"}
        />
      </div>
      <Panel title="Derniers paiements">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : list.length === 0 ? (
          <Empty>Aucun paiement. Cherchez un élève ci-dessus pour encaisser.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {list.slice(0, 15).map((p) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2">
                <span className={cn("min-w-0", p.cancelled_at && "line-through opacity-60")}>
                  <span className="block truncate text-sm font-medium">
                    {name(p.enrollment_id)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {day(p.paid_at)} · {p.receipt_no ?? "en attente d'envoi"}
                  </span>
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatMoney(p.amount, p.currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ Impayés */

function Unpaid() {
  const ctx = useSchool();
  const enr = useEnrollments(ctx).data ?? [];
  const classes = useClasses(ctx).data ?? [];
  const fees = useFees(ctx).data ?? [];
  const links = useParentLinks(ctx).data ?? [];
  const reminders = useReminders(ctx).data ?? [];
  const { list } = useYearPayments();
  const sync = useSync();
  const [classId, setClassId] = useState("");

  const scope = classId ? enr.filter((e) => e.class_id === classId) : enr;
  const owing = debtors(scope, fees, list);
  const byId = new Map(enr.map((e) => [e.id, e]));
  const hasParent = (studentId: string) => links.some((l) => l.student_id === studentId);
  const pendingFor = (studentId: string) =>
    sync.pending.some((o) => o.table === "reminders" && o.payload["student_id"] === studentId);
  const lastReminder = (studentId: string) => reminders.find((r) => r.student_id === studentId);

  function remind(items: typeof owing) {
    for (const d of items) {
      const e = byId.get(d.enrollmentId);
      if (!e) continue;
      const id = crypto.randomUUID();
      void enqueue({
        id: `reminder:${id}`,
        table: "reminders",
        onConflict: "id",
        label: `Rappel pour ${studentName(e.students)}`,
        payload: {
          id,
          school_id: ctx.schoolId,
          student_id: e.student_id,
          message: reminderMessage(studentName(e.students), d.totals),
          created_by: ctx.userId,
        },
      });
    }
    toast.success(items.length > 1 ? `${items.length} rappels envoyés` : "Rappel envoyé");
  }

  const reachable = owing.filter((d) => hasParent(byId.get(d.enrollmentId)?.student_id ?? ""));

  return (
    <>
      <NSelect aria-label="Classe" value={classId} onChange={(e) => setClassId(e.target.value)}>
        <option value="">Toutes les classes</option>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </NSelect>
      <Panel
        title={`${owing.length} élève(s) avec un reste à payer`}
        right={
          reachable.length > 1 ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                confirm(`Envoyer un rappel aux parents de ${reachable.length} élèves ?`) &&
                remind(reachable)
              }
            >
              <Bell /> Rappeler tous
            </Button>
          ) : null
        }
      >
        {fees.length === 0 ? (
          <Empty>Aucun frais défini. Commencez par l'onglet « Frais ».</Empty>
        ) : owing.length === 0 ? (
          <Empty>Tout est payé. Bravo !</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {owing.map((d) => {
              const e = byId.get(d.enrollmentId)!;
              const last = lastReminder(e.student_id);
              const parent = hasParent(e.student_id);
              return (
                <li
                  key={d.enrollmentId}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {studentName(e.students)}
                    </span>
                    <span className="block text-sm font-semibold text-destructive">
                      {formatRemaining(d.totals)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {classes.find((c) => c.id === e.class_id)?.name}
                      {!parent
                        ? " · aucun parent lié"
                        : pendingFor(e.student_id)
                          ? " · rappel en attente d'envoi"
                          : last
                            ? ` · rappel le ${day(last.sent_at)}${last.read_at ? " (lu)" : ""}`
                            : ""}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!parent}
                    aria-label={`Envoyer un rappel pour ${studentName(e.students)}`}
                    onClick={() => remind([d])}
                  >
                    <Bell /> Rappel
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">
        Le rappel apparaît dans l'espace du parent. Un élève sans parent lié ne peut pas recevoir de
        rappel : liez un parent dans l'onglet Élèves.
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ Frais */

function Fees() {
  const ctx = useSchool();
  const classes = useClasses(ctx).data ?? [];
  const fees = useFees(ctx).data ?? [];
  const [picked, setPicked] = useState("");
  const classId = picked || classes[0]?.id || "";
  const { run, busy } = useAction();
  const empty = { label: "Minerval", tranche: "1", amount: "", currency: "USD", due: "" };
  const [f, setF] = useState(empty);
  const mine = fees
    .filter((x) => x.class_id === classId)
    .sort((a, b) => a.tranche - b.tranche || a.label.localeCompare(b.label));

  async function add(e: FormEvent) {
    e.preventDefault();
    const amount = parseAmount(f.amount);
    if (amount === null) return void toast.error("Montant invalide.");
    const ok = await run(
      "Frais ajouté",
      () =>
        must(
          supabase.from("fee_items").insert({
            school_id: ctx.schoolId,
            class_id: classId,
            year_id: ctx.yearId!,
            label: f.label.trim(),
            tranche: Number(f.tranche),
            amount,
            currency: f.currency,
            due_date: f.due || null,
          }),
        ),
      ["fees"],
    );
    if (ok)
      setF({
        ...empty,
        label: f.label,
        currency: f.currency,
        tranche: String(Number(f.tranche) + 1),
      });
  }

  function remove(id: string, name: string) {
    if (!confirm(`Supprimer « ${name} » ?`)) return;
    void run("Frais supprimé", () => must(supabase.from("fee_items").delete().eq("id", id)), [
      "fees",
    ]);
  }

  if (classes.length === 0) return <Empty>Aucune classe. Créez d'abord les classes.</Empty>;
  return (
    <>
      <NSelect aria-label="Classe" value={classId} onChange={(e) => setPicked(e.target.value)}>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </NSelect>
      <Panel title="Frais de la classe">
        {mine.length === 0 ? (
          <Empty>Aucun frais pour cette classe.</Empty>
        ) : (
          <ul className="divide-y divide-border">
            {mine.map((x) => (
              <li
                key={x.id}
                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{feeName(x)}</span>
                  {x.due_date ? (
                    <span className="text-xs text-muted-foreground">
                      À payer avant le {day(x.due_date)}
                    </span>
                  ) : null}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatMoney(x.amount, x.currency)}
                </span>
                <button
                  type="button"
                  aria-label={`Supprimer ${feeName(x)}`}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                  onClick={() => remove(x.id, feeName(x))}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Ajouter un frais">
        <form onSubmit={add} className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <Field label="Libellé">
              <Input
                required
                value={f.label}
                onChange={(e) => setF({ ...f, label: e.target.value })}
              />
            </Field>
            <Field label="Tranche">
              <Input
                required
                type="number"
                min={1}
                inputMode="numeric"
                value={f.tranche}
                onChange={(e) => setF({ ...f, tranche: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
            <Field label="Montant">
              <Input
                required
                inputMode="decimal"
                value={f.amount}
                onChange={(e) => setF({ ...f, amount: e.target.value })}
              />
            </Field>
            <Field label="Monnaie">
              <NSelect
                value={f.currency}
                onChange={(e) => setF({ ...f, currency: e.target.value })}
              >
                <option value="USD">$ (USD)</option>
                <option value="CDF">FC (CDF)</option>
              </NSelect>
            </Field>
          </div>
          <Field label="À payer avant le (facultatif)">
            <Input
              type="date"
              value={f.due}
              onChange={(e) => setF({ ...f, due: e.target.value })}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={busy || !classId}>
            Ajouter
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">
          Un frais déjà payé par un élève ne peut plus être supprimé.
        </p>
      </Panel>
    </>
  );
}
