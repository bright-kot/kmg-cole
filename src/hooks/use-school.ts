import { useRouteContext } from "@tanstack/react-router";
import type { SchoolCtx } from "@/lib/school-context";

/** School context provided by the role layouts (direction / enseignant / parent). */
export function useSchool(): SchoolCtx {
  const ctx = useRouteContext({ strict: false }) as { school?: SchoolCtx };
  if (!ctx.school) throw new Error("Contexte école manquant");
  return ctx.school;
}
