import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { loadSchoolContext, type Role, type SchoolCtx } from "./school-context";

/**
 * Guard for a role area. The session is read from local storage, so it works offline;
 * the school context falls back to the IndexedDB cache when the network is down.
 */
export async function requireRole(role: Role): Promise<{ school: SchoolCtx }> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw redirect({ to: "/", search: { role } });
  const school = await loadSchoolContext(userId, role);
  if (!school) throw redirect({ to: "/", search: { role, error: "role" } });
  return { school };
}

export async function signOut() {
  await supabase.auth.signOut();
}
