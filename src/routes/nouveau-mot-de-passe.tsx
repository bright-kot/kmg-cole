import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Field } from "@/components/kmg";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

// Opened from the « Mot de passe oublié » e-mail: the link signs the user in for this purpose
// only (recovery session read from the URL), then the new password is saved.
export const Route = createFileRoute("/nouveau-mot-de-passe")({
  ssr: false,
  head: () => ({ meta: [{ title: "Nouveau mot de passe — KMG École" }] }),
  component: NewPassword,
});

function NewPassword() {
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "done">("checking");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && event === "SIGNED_IN")) setState("ready");
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      if (s.session) setState("ready");
      else if (!/access_token|code=/.test(window.location.hash + window.location.search))
        setState("invalid");
    });
    const t = window.setTimeout(() => setState((s) => (s === "checking" ? "invalid" : s)), 8000);
    return () => {
      data.subscription.unsubscribe();
      window.clearTimeout(t);
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setError("Les deux mots de passe ne sont pas identiques.");
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password: pw });
      if (err) return setError("Changement impossible. Redemandez un lien depuis l'application.");
      await supabase.auth.signOut();
      setState("done");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-4 shadow-card">
        <h1 className="font-display text-xl font-extrabold text-primary">Nouveau mot de passe</h1>
        {state === "checking" ? (
          <p className="text-sm text-muted-foreground">Vérification du lien…</p>
        ) : state === "invalid" ? (
          <p className="text-sm">
            Ce lien n'est plus valable. Dans l'application, touchez « Mot de passe oublié ? » pour
            en recevoir un nouveau.
          </p>
        ) : state === "done" ? (
          <>
            <p className="text-sm">
              Mot de passe changé. Retournez dans l'application KMG École et connectez-vous avec le
              nouveau mot de passe.
            </p>
            <Link
              to="/"
              search={{ role: "direction" }}
              className="text-sm font-semibold text-primary"
            >
              Aller à la connexion
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Nouveau mot de passe" hint="8 caractères minimum">
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </Field>
            <Field label="Retapez-le">
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
              />
            </Field>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button type="submit" className="h-11 w-full" disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
