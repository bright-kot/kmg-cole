import { supabase } from "@/integrations/supabase/client";
import { cached } from "./offline";

export type Role = "direction" | "enseignant" | "parent";
export const ROLE_LABEL: Record<Role, string> = { direction: "Direction", enseignant: "Enseignant", parent: "Parent" };
export const ROLE_HOME: Record<Role, "/direction" | "/enseignant" | "/parent"> = {
  direction: "/direction",
  enseignant: "/enseignant",
  parent: "/parent",
};

export interface SchoolCtx {
  userId: string;
  role: Role;
  schoolId: string;
  schoolName: string;
  fullName: string;
  yearId: string | null;
  yearLabel: string | null;
}

/** School the user belongs to with this role (first one), its active year. Null when the user lacks the role. */
export async function loadSchoolContext(userId: string, role: Role): Promise<SchoolCtx | null> {
  return cached(`ctx:${role}:${userId}`, async () => {
    const { data: roles, error } = await supabase
      .from("user_roles")
      .select("school_id")
      .eq("user_id", userId)
      .eq("role", role)
      .limit(1);
    if (error) throw new Error(error.message);
    const schoolId = roles?.[0]?.school_id;
    if (!schoolId) return null;
    const [school, year, member] = await Promise.all([
      supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
      supabase.from("academic_years").select("id,label").eq("school_id", schoolId).eq("is_active", true).limit(1),
      supabase.from("members").select("full_name").eq("school_id", schoolId).eq("user_id", userId).maybeSingle(),
    ]);
    if (school.error) throw new Error(school.error.message);
    return {
      userId,
      role,
      schoolId,
      schoolName: school.data?.name ?? "École",
      fullName: member.data?.full_name ?? "",
      yearId: year.data?.[0]?.id ?? null,
      yearLabel: year.data?.[0]?.label ?? null,
    };
  });
}
