import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Field } from "@/components/kmg";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { isPhoneLogin, toAuthEmail } from "@/lib/auth-ids";
import { loadSchoolContext, ROLE_HOME, ROLE_LABEL, type Role } from "@/lib/school-context";
import { cn } from "@/lib/utils";
import { API_ORIGIN } from "@/lib/mobile";

const search = z.object({
  role: z.enum(["direction", "enseignant", "parent"]).optional(),
  error: z.enum(["role"]).optional(),
});

export const Route = createFileRoute("/")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Connexion — KMG École" },
      { name: "description", content: "Connexion direction, enseignants et parents à KMG École." },
    ],
  }),
  component: Login,
});

const ROLES: Role[] = ["direction", "enseignant", "parent"];
const HINT: Record<Role, string> = {
  direction: "Adresse e-mail de la direction",
  enseignant: "E-mail ou numéro de téléphone donné par l'école",
  parent: "Numéro de téléphone donné par l'école (ex. 0812345678)",
};

function Login() {
  const s = Route.useSearch();
  const navigate = useNavigate();
  const [role, setRole] = useState<Role>(s.role ?? "parent");
  const [mode, setMode] = useState<"login" | "create">("login");

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-sm space-y-6">
        <div className="text-center">
          <img src="/icon-192.png" alt="" className="mx-auto size-16 rounded-2xl" />
          <h1 className="mt-3 font-display text-3xl font-extrabold text-primary">KMG École</h1>
          <p className="text-sm text-muted-foreground">Gestion scolaire, même sans connexion</p>
        </div>

        {mode === "login" ? (
          <>
            <div role="tablist" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {ROLES.map((r) => (
                <button
                  key={r}
                  role="tab"
                  type="button"
                  aria-selected={role === r}
                  onClick={() => setRole(r)}
                  className={cn(
                    "rounded-md py-2 text-sm font-semibold text-muted-foreground",
                    role === r && "bg-card text-primary shadow-sm",
                  )}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
            {s.error === "role" && s.role === role ? (
              <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                Ce compte n'a pas accès à l'espace {ROLE_LABEL[role]}.
              </p>
            ) : null}
            <LoginForm
              key={role}
              role={role}
              onDone={() => void navigate({ to: ROLE_HOME[role] })}
            />
            {role === "direction" ? (
              <p className="text-center text-sm text-muted-foreground">
                Nouvelle école ?{" "}
                <button
                  type="button"
                  className="font-semibold text-primary underline"
                  onClick={() => setMode("create")}
                >
                  Créer un compte école
                </button>
              </p>
            ) : null}
          </>
        ) : (
          <CreateSchool onBack={() => setMode("login")} />
        )}
      </div>
    </div>
  );
}

function LoginForm({ role, onDone }: { role: Role; onDone: () => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (role === "direction" && isPhoneLogin(identifier)) {
      toast.error("La direction se connecte avec son adresse e-mail.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: toAuthEmail(identifier),
        password,
      });
      if (error || !data.user) {
        toast.error(
          /fetch|network/i.test(error?.message ?? "")
            ? "Pas de connexion internet."
            : "Identifiant ou mot de passe incorrect.",
        );
        return;
      }
      const ctx = await loadSchoolContext(data.user.id, role);
      if (!ctx) {
        await supabase.auth.signOut();
        toast.error(`Ce compte n'a pas accès à l'espace ${ROLE_LABEL[role]}.`);
        return;
      }
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-card"
    >
      <Field label={role === "parent" ? "Téléphone" : "Identifiant"} hint={HINT[role]}>
        <Input
          required
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode={role === "parent" ? "tel" : role === "direction" ? "email" : "text"}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </Field>
      <Field label="Mot de passe">
        <PasswordInput
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy ? "Connexion…" : `Entrer — ${ROLE_LABEL[role]}`}
      </Button>
      <ForgotPassword role={role} identifier={identifier} />
    </form>
  );
}

/** Direction: reset link by e-mail. Teachers and parents: the direction sets a new password. */
function ForgotPassword({ role, identifier }: { role: Role; identifier: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        className="w-full text-center text-sm font-medium text-primary"
        onClick={() => setOpen(true)}
      >
        Mot de passe oublié ?
      </button>
    );
  if (role !== "direction")
    return (
      <p className="rounded-lg bg-muted p-3 text-sm">
        Demandez à la direction de l'école : elle peut vous donner un nouveau mot de passe depuis
        l'onglet « Comptes ».
      </p>
    );

  async function send() {
    const email = identifier.trim().toLowerCase();
    if (!email.includes("@")) {
      toast.error("Écrivez d'abord votre adresse e-mail dans « Identifiant ».");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${API_ORIGIN ?? window.location.origin}/nouveau-mot-de-passe`,
      });
      if (error && /fetch|network/i.test(error.message)) {
        toast.error("Pas de connexion internet.");
        return;
      }
      // Same message whether the address exists or not.
      toast.success(
        "Si ce compte existe, un e-mail vient d'être envoyé. Ouvrez le lien qu'il contient.",
      );
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
      <p>
        Nous allons envoyer un lien à <strong>{identifier.trim() || "votre adresse e-mail"}</strong>{" "}
        pour choisir un nouveau mot de passe.
      </p>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={() => void send()}
      >
        {busy ? "Envoi…" : "Envoyer le lien"}
      </Button>
    </div>
  );
}

function CreateSchool({ onBack }: { onBack: () => void }) {
  const [f, setF] = useState({ school: "", city: "", fullName: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const navigate = useNavigate();
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      // The handle_new_user trigger creates the school and the direction role from this metadata.
      const { data, error } = await supabase.auth.signUp({
        email: f.email.trim().toLowerCase(),
        password: f.password,
        options: {
          data: { school_name: f.school.trim(), city: f.city.trim(), full_name: f.fullName.trim() },
          // In the Android app the page origin is https://localhost: send the link to the site.
          ...(typeof window !== "undefined"
            ? { emailRedirectTo: API_ORIGIN ?? window.location.origin }
            : {}),
        },
      });
      if (error) {
        toast.error(
          /already|registered/i.test(error.message)
            ? "Cet e-mail est déjà utilisé."
            : "Création impossible. Réessayez.",
        );
        return;
      }
      if (data.session) void navigate({ to: "/direction" });
      else setSent(true);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-4 text-sm shadow-card">
        <p>
          Un e-mail de confirmation a été envoyé à <b>{f.email}</b>. Ouvrez le lien, puis
          connectez-vous.
        </p>
        <Button variant="outline" className="w-full" onClick={onBack}>
          Retour à la connexion
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-card"
    >
      <h2 className="font-display text-lg font-extrabold">Créer un compte école</h2>
      <Field label="Nom de l'école">
        <Input required minLength={2} value={f.school} onChange={up("school")} />
      </Field>
      <Field label="Ville">
        <Input value={f.city} onChange={up("city")} placeholder="Kinshasa" />
      </Field>
      <Field label="Votre nom complet">
        <Input required minLength={2} value={f.fullName} onChange={up("fullName")} />
      </Field>
      <Field label="E-mail">
        <Input required type="email" autoComplete="email" value={f.email} onChange={up("email")} />
      </Field>
      <Field label="Mot de passe" hint="8 caractères minimum">
        <PasswordInput
          required
          minLength={8}
          autoComplete="new-password"
          value={f.password}
          onChange={up("password")}
        />
      </Field>
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy ? "Création…" : "Créer l'école"}
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={onBack}>
        Retour
      </Button>
    </form>
  );
}
