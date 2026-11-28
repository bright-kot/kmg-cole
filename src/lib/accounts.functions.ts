import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { toAuthEmail } from "./auth-ids";

const schema = z.object({
  schoolId: z.string().uuid(),
  role: z.enum(["enseignant", "parent"]),
  fullName: z.string().trim().min(2).max(120),
  login: z.string().trim().min(5).max(120),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(8).max(72),
});

// Direction creates teacher/parent accounts. Caller must be direction of that school.
export const createMemberAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_school_role", { _school: data.schoolId, _role: "direction" });
    if (!ok) return { error: "Action réservée à la direction." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = toAuthEmail(data.login);
    const created = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });
    if (created.error || !created.data.user) {
      const msg = created.error?.message ?? "";
      return { error: /already|exists|registered/i.test(msg) ? "Cet identifiant est déjà utilisé." : "Création du compte impossible." };
    }
    const uid = created.data.user.id;
    const r1 = await supabaseAdmin.from("user_roles").insert({ user_id: uid, school_id: data.schoolId, role: data.role });
    const r2 = await supabaseAdmin.from("members").insert({
      school_id: data.schoolId,
      user_id: uid,
      full_name: data.fullName,
      phone: data.phone ?? null,
      login: data.login,
    });
    if (r1.error || r2.error) {
      console.error(r1.error ?? r2.error);
      return { error: "Compte créé mais rattachement à l'école échoué." };
    }
    return { userId: uid };
  });
