// Pure helpers for the direction's management screens (tested in src/test/admin.test.ts).
import { isNetworkError } from "./outbox-core";

/** Turns a Supabase/Postgres error into a short French message for a toast. */
export function friendlyError(message: string): string {
  if (isNetworkError(message)) return "Pas de connexion : cette action demande internet.";
  if (/duplicate key|unique constraint|already exists/i.test(message))
    return "Cet élément existe déjà.";
  if (/foreign key|violates.*constraint.*references|still referenced/i.test(message))
    return "Impossible : des données y sont encore liées.";
  if (/row-level security|permission denied/i.test(message))
    return "Action non autorisée pour votre compte.";
  if (/JWT|session/i.test(message)) return "Session expirée : reconnectez-vous.";
  return message || "Opération impossible.";
}

/** Letters and digits that cannot be confused when read aloud or copied by hand (no 0/O, 1/l/I). */
const PW_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

/** Temporary password the direction hands to a parent or teacher. */
export function generatePassword(
  length = 8,
  rand: (n: number) => Uint32Array = randomValues,
): string {
  const r = rand(length);
  let out = "";
  for (let i = 0; i < length; i++) out += PW_CHARS[r[i]! % PW_CHARS.length];
  return out;
}
function randomValues(n: number) {
  return crypto.getRandomValues(new Uint32Array(n));
}

export interface StudentInput {
  last_name: string;
  post_name: string;
  first_name: string;
  sex: string;
  birth_date: string;
  matricule: string;
}

/** Normalises the student form: names in capitals (as on RDC registers), empty fields become null. */
export function normalizeStudent(f: StudentInput) {
  const clean = (v: string) => v.trim().replace(/\s+/g, " ");
  const upper = (v: string) => clean(v).toLocaleUpperCase("fr");
  const first = clean(f.first_name);
  const last = upper(f.last_name);
  if (last.length < 2) throw new Error("Le nom de l'élève est obligatoire.");
  if (f.sex && f.sex !== "M" && f.sex !== "F") throw new Error("Sexe invalide.");
  if (f.birth_date && Number.isNaN(Date.parse(f.birth_date)))
    throw new Error("Date de naissance invalide.");
  return {
    last_name: last,
    post_name: upper(f.post_name) || null,
    first_name: first ? first[0]!.toLocaleUpperCase("fr") + first.slice(1) : null,
    sex: (f.sex || null) as "M" | "F" | null,
    birth_date: f.birth_date || null,
    matricule: clean(f.matricule) || null,
  };
}

/** A student can only be deleted when nothing is recorded for them (grades and payments are history). */
export function deleteBlocker(counts: { grades: number; payments: number }): string | null {
  if (counts.payments > 0) return `${counts.payments} paiement(s) enregistré(s)`;
  if (counts.grades > 0) return `${counts.grades} note(s) enregistrée(s)`;
  return null;
}

export function matchesSearch(text: string, query: string) {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const q = norm(query.trim());
  return !q || q.split(/\s+/).every((w) => norm(text).includes(w));
}
