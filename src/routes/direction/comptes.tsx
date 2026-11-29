import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Copy, KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Empty, Field, NSelect, Page, Panel } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMembers, useParentLinks } from "@/hooks/use-school-data";
import { useSchool } from "@/hooks/use-school";
import { createMemberAccount, resetMemberPassword } from "@/lib/accounts.functions";
import { friendlyError, generatePassword, matchesSearch } from "@/lib/admin";
import { ROLE_LABEL, type Role } from "@/lib/school-context";

export const Route = createFileRoute("/direction/comptes")({
  head: () => ({ meta: [{ title: "Comptes — KMG École" }] }),
  component: AccountsPage,
});

type MemberRole = Exclude<Role, "direction">;

function Credentials({
  login,
  password,
  onClose,
}: {
  login: string;
  password: string;
  onClose: () => void;
}) {
  const text = `KMG École\nIdentifiant : ${login}\nMot de passe : ${password}`;
  return (
    <div className="space-y-3 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
      <p className="font-semibold">À transmettre à la personne (affiché une seule fois) :</p>
      <p>
        Identifiant : <b>{login}</b>
        <br />
        Mot de passe : <b className="font-mono tracking-wider">{password}</b>
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard?.writeText(text).then(() => toast.success("Copié"))
          }
        >
          <Copy /> Copier
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </div>
  );
}

function AccountsPage() {
  const ctx = useSchool();
  const members = useMembers(ctx);
  const links = useParentLinks(ctx).data ?? [];
  const [role, setRole] = useState<MemberRole | "">("");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState<{ login: string; password: string } | null>(null);

  const rows = (members.data ?? []).filter(
    (m) =>
      (!role || m.roles.includes(role)) &&
      matchesSearch(`${m.full_name} ${m.login ?? ""} ${m.phone ?? ""}`, search),
  );

  return (
    <Page title="Comptes" subtitle="Enseignants et parents">
      <NewAccount onCreated={setShown} />
      {shown ? <Credentials {...shown} onClose={() => setShown(null)} /> : null}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)] gap-2">
        <Input
          type="search"
          placeholder="Rechercher…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <NSelect
          aria-label="Filtrer par rôle"
          value={role}
          onChange={(e) => setRole(e.target.value as MemberRole | "")}
        >
          <option value="">Tous</option>
          <option value="enseignant">Enseignants</option>
          <option value="parent">Parents</option>
        </NSelect>
      </div>
      {members.isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : rows.length === 0 ? (
        <Empty>Aucun compte.</Empty>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card shadow-card">
          {rows.map((m) => {
            const kids = links.filter((l) => l.parent_id === m.user_id).length;
            const isDirection = m.roles.includes("direction");
            return (
              <li
                key={m.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{m.full_name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {m.roles.map((r) => ROLE_LABEL[r]).join(", ")}
                    {m.login ? ` · ${m.login}` : ""}
                    {m.roles.includes("parent") ? ` · ${kids} enfant(s)` : ""}
                  </div>
                </div>
                {isDirection ? null : (
                  <ResetPassword
                    userId={m.user_id}
                    login={m.login ?? m.full_name}
                    onDone={setShown}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}

function ResetPassword({
  userId,
  login,
  onDone,
}: {
  userId: string;
  login: string;
  onDone: (c: { login: string; password: string }) => void;
}) {
  const ctx = useSchool();
  const [busy, setBusy] = useState(false);
  async function reset() {
    if (!confirm(`Donner un nouveau mot de passe à ${login} ? L'ancien ne marchera plus.`)) return;
    const password = generatePassword();
    setBusy(true);
    try {
      const res = await resetMemberPassword({ data: { schoolId: ctx.schoolId, userId, password } });
      if ("error" in res) toast.error(res.error);
      else onDone({ login, password });
    } catch (e) {
      toast.error(friendlyError(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={`Nouveau mot de passe pour ${login}`}
      disabled={busy}
      onClick={reset}
    >
      <KeyRound />
    </Button>
  );
}

function NewAccount({
  onCreated,
}: {
  onCreated: (c: { login: string; password: string }) => void;
}) {
  const ctx = useSchool();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ role: "parent" as MemberRole, fullName: "", login: "", phone: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const password = generatePassword();
    setBusy(true);
    try {
      const login = f.login.trim();
      const phone = f.phone.trim() || (login.includes("@") ? "" : login);
      const res = await createMemberAccount({
        data: {
          schoolId: ctx.schoolId,
          role: f.role,
          fullName: f.fullName.trim(),
          login,
          password,
          ...(phone ? { phone } : {}),
        },
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      toast.success("Compte créé");
      onCreated({ login, password });
      setF({ ...f, fullName: "", login: "", phone: "" });
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["members"] });
    } catch (e) {
      toast.error(friendlyError(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        Créer un compte
      </Button>
    );

  return (
    <Panel title="Nouveau compte">
      <form onSubmit={submit} className="space-y-3">
        <div role="radiogroup" className="grid grid-cols-2 gap-2">
          {(["parent", "enseignant"] as const).map((r) => (
            <label
              key={r}
              className="flex items-center justify-center gap-2 rounded-md border border-border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
            >
              <input
                type="radio"
                name="role"
                checked={f.role === r}
                onChange={() => setF({ ...f, role: r })}
              />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </div>
        <Field label="Nom complet">
          <Input
            required
            minLength={2}
            value={f.fullName}
            onChange={(e) => setF({ ...f, fullName: e.target.value })}
          />
        </Field>
        <Field
          label="Identifiant de connexion"
          hint={
            f.role === "parent"
              ? "Numéro de téléphone du parent (ex. 0812345678)"
              : "Téléphone ou e-mail"
          }
        >
          <Input
            required
            minLength={5}
            inputMode={f.role === "parent" ? "tel" : "text"}
            value={f.login}
            onChange={(e) => setF({ ...f, login: e.target.value })}
          />
        </Field>
        {f.login.includes("@") ? (
          <Field label="Téléphone (facultatif)">
            <Input
              inputMode="tel"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </Field>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Un mot de passe provisoire sera généré et affiché après la création.
        </p>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Création…" : "Créer"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Annuler
          </Button>
        </div>
      </form>
    </Panel>
  );
}
