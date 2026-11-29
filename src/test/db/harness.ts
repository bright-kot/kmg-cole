// Runs the real Supabase migrations on PGlite (Postgres compiled to WebAssembly) with a
// minimal stand-in for what Supabase provides: the anon/authenticated/service_role roles,
// auth.users and auth.uid(). Lets Vitest check RLS policies and triggers without a server.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth, public to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
`;

export type Db = PGlite & {
  /** Runs fn as a signed-in user (role authenticated, RLS applies), then rolls back to superuser. */
  as<T>(userId: string, fn: () => Promise<T>): Promise<T>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T>;
};

export async function createDb(): Promise<Db> {
  const pg = await PGlite.create();
  await pg.exec(SUPABASE_STUB);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    } catch (e) {
      throw new Error(`Migration ${file} : ${(e as Error).message}`);
    }
  }
  const db = pg as unknown as Db;
  db.as = async (userId, fn) => {
    await pg.exec(`select set_config('request.jwt.claim.sub', '${userId}', false); set role authenticated;`);
    try {
      return await fn();
    } finally {
      await pg.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  };
  db.one = async <T,>(sql: string, params: unknown[] = []) => {
    const r = await pg.query<T>(sql, params);
    return r.rows[0] as T;
  };
  return db;
}

/** Two schools, each with a direction, a teacher, a parent, a class with one course and one pupil. */
export async function seedTwoSchools(db: Db) {
  const mk = async (tag: string) => {
    const dir = await db.one<{ id: string }>(
      `insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id`,
      [`dir-${tag}@ecole.cd`, { school_name: `École ${tag}`, full_name: `Direction ${tag}` }],
    );
    const { school_id } = await db.one<{ school_id: string }>(`select school_id from public.user_roles where user_id = $1`, [dir.id]);
    const teacher = await db.one<{ id: string }>(`insert into auth.users(email) values ($1) returning id`, [`prof-${tag}@ecole.cd`]);
    const parent = await db.one<{ id: string }>(`insert into auth.users(email) values ($1) returning id`, [`parent-${tag}@ecole.cd`]);
    await db.query(`insert into public.user_roles(user_id, school_id, role) values ($1,$3,'enseignant'), ($2,$3,'parent')`, [
      teacher.id,
      parent.id,
      school_id,
    ]);
    const year = await db.one<{ id: string }>(
      `insert into public.academic_years(school_id, label, is_active) values ($1,'2026-2027',true) returning id`,
      [school_id],
    );
    const cls = await db.one<{ id: string }>(`insert into public.classes(school_id, year_id, name) values ($1,$2,'1re A') returning id`, [
      school_id,
      year.id,
    ]);
    const subject = await db.one<{ id: string }>(
      `insert into public.subjects(school_id, class_id, name, max_points) values ($1,$2,'Mathématiques',20) returning id`,
      [school_id, cls.id],
    );
    const student = await db.one<{ id: string }>(`insert into public.students(school_id, last_name) values ($1,$2) returning id`, [
      school_id,
      `ELEVE ${tag}`,
    ]);
    const enrollment = await db.one<{ id: string }>(
      `insert into public.enrollments(school_id, student_id, class_id, year_id) values ($1,$2,$3,$4) returning id`,
      [school_id, student.id, cls.id, year.id],
    );
    await db.query(`insert into public.teacher_assignments(school_id, teacher_id, class_id, subject_id) values ($1,$2,$3,$4)`, [
      school_id,
      teacher.id,
      cls.id,
      subject.id,
    ]);
    await db.query(`insert into public.parent_students(school_id, parent_id, student_id) values ($1,$2,$3)`, [
      school_id,
      parent.id,
      student.id,
    ]);
    const fee = await db.one<{ id: string }>(
      `insert into public.fee_items(school_id, class_id, year_id, label, tranche, amount, currency)
       values ($1,$2,$3,'Minerval',1,50,'USD') returning id`,
      [school_id, cls.id, year.id],
    );
    return {
      schoolId: school_id,
      directionId: dir.id,
      teacherId: teacher.id,
      parentId: parent.id,
      yearId: year.id,
      classId: cls.id,
      subjectId: subject.id,
      studentId: student.id,
      enrollmentId: enrollment.id,
      feeId: fee.id,
    };
  };
  return { a: await mk("A"), b: await mk("B") };
}
