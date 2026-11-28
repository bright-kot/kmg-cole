
create type public.app_role as enum ('direction','enseignant','parent');

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  address text,
  phone text,
  receipt_counter integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, school_id, role)
);
create index user_roles_school_idx on public.user_roles(school_id);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null,
  full_name text not null,
  phone text,
  login text,
  created_at timestamptz not null default now(),
  unique (school_id, user_id)
);
create index members_user_idx on public.members(user_id);

-- Helper functions (security definer, avoid recursive RLS)
create or replace function public.my_school_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct school_id from public.user_roles where user_id = auth.uid()
$$;
create or replace function public.direction_school_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.user_roles where user_id = auth.uid() and role = 'direction'
$$;
create or replace function public.has_school_role(_school uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and school_id = _school and role = _role)
$$;

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  label text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);
create index academic_years_school_idx on public.academic_years(school_id);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year_id uuid not null references public.academic_years(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create index classes_school_idx on public.classes(school_id);
create index classes_year_idx on public.classes(year_id);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  name text not null,
  max_points integer not null default 10 check (max_points > 0),
  created_at timestamptz not null default now()
);
create index subjects_school_idx on public.subjects(school_id);
create index subjects_class_idx on public.subjects(class_id);

create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teacher_id uuid not null,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  unique (teacher_id, subject_id)
);
create index ta_school_idx on public.teacher_assignments(school_id);
create index ta_class_idx on public.teacher_assignments(class_id);
create index ta_subject_idx on public.teacher_assignments(subject_id);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  matricule text,
  last_name text not null,
  post_name text,
  first_name text,
  sex text check (sex in ('M','F')),
  birth_date date,
  created_at timestamptz not null default now()
);
create index students_school_idx on public.students(school_id);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  year_id uuid not null references public.academic_years(id) on delete cascade,
  unique (student_id, year_id)
);
create index enrollments_school_idx on public.enrollments(school_id);
create index enrollments_class_idx on public.enrollments(class_id);
create index enrollments_year_idx on public.enrollments(year_id);

create table public.parent_students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  parent_id uuid not null,
  student_id uuid not null references public.students(id) on delete cascade,
  unique (parent_id, student_id)
);
create index ps_school_idx on public.parent_students(school_id);
create index ps_student_idx on public.parent_students(student_id);

create table public.grades (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  period text not null check (period in ('P1','P2','EX1','P3','P4','EX2')),
  score numeric(6,2) not null check (score >= 0),
  entered_by uuid,
  updated_at timestamptz not null default now(),
  unique (enrollment_id, subject_id, period)
);
create index grades_school_idx on public.grades(school_id);
create index grades_subject_idx on public.grades(subject_id);

create table public.fee_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  year_id uuid not null references public.academic_years(id) on delete cascade,
  label text not null,
  tranche integer not null default 1 check (tranche > 0),
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null check (currency in ('CDF','USD')),
  due_date date,
  created_at timestamptz not null default now()
);
create index fee_items_school_idx on public.fee_items(school_id);
create index fee_items_class_idx on public.fee_items(class_id);
create index fee_items_year_idx on public.fee_items(year_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  fee_item_id uuid not null references public.fee_items(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency in ('CDF','USD')),
  paid_at timestamptz not null default now(),
  method text not null default 'Espèces',
  receipt_no text,
  received_by uuid,
  note text,
  created_at timestamptz not null default now()
);
create index payments_school_idx on public.payments(school_id, paid_at desc);
create index payments_enrollment_idx on public.payments(enrollment_id);
create index payments_fee_idx on public.payments(fee_item_id);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  message text not null,
  created_by uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index reminders_school_idx on public.reminders(school_id);
create index reminders_student_idx on public.reminders(student_id, created_at desc);

-- Role helpers depending on tables
create or replace function public.teacher_class_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select class_id from public.teacher_assignments where teacher_id = auth.uid()
$$;
create or replace function public.teacher_subject_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select subject_id from public.teacher_assignments where teacher_id = auth.uid()
$$;
create or replace function public.teacher_student_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.student_id from public.enrollments e join public.teacher_assignments t on t.class_id = e.class_id where t.teacher_id = auth.uid()
$$;
create or replace function public.parent_student_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select student_id from public.parent_students where parent_id = auth.uid()
$$;
create or replace function public.parent_enrollment_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.enrollments e join public.parent_students p on p.student_id = e.student_id where p.parent_id = auth.uid()
$$;
create or replace function public.parent_class_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.class_id from public.enrollments e join public.parent_students p on p.student_id = e.student_id where p.parent_id = auth.uid()
$$;

revoke execute on function public.my_school_ids(), public.direction_school_ids(), public.has_school_role(uuid, public.app_role),
  public.teacher_class_ids(), public.teacher_subject_ids(), public.teacher_student_ids(),
  public.parent_student_ids(), public.parent_enrollment_ids(), public.parent_class_ids() from public, anon;
grant execute on function public.my_school_ids(), public.direction_school_ids(), public.has_school_role(uuid, public.app_role),
  public.teacher_class_ids(), public.teacher_subject_ids(), public.teacher_student_ids(),
  public.parent_student_ids(), public.parent_enrollment_ids(), public.parent_class_ids() to authenticated, service_role;

-- Grants
grant select, update on public.schools to authenticated;
grant select on public.user_roles to authenticated;
grant select, insert, update, delete on public.members, public.academic_years, public.classes, public.subjects,
  public.teacher_assignments, public.students, public.enrollments, public.parent_students, public.grades,
  public.fee_items, public.payments, public.reminders to authenticated;
grant all on public.schools, public.user_roles, public.members, public.academic_years, public.classes, public.subjects,
  public.teacher_assignments, public.students, public.enrollments, public.parent_students, public.grades,
  public.fee_items, public.payments, public.reminders to service_role;

alter table public.schools enable row level security;
alter table public.user_roles enable row level security;
alter table public.members enable row level security;
alter table public.academic_years enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.teacher_assignments enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
alter table public.parent_students enable row level security;
alter table public.grades enable row level security;
alter table public.fee_items enable row level security;
alter table public.payments enable row level security;
alter table public.reminders enable row level security;

create policy "Members read their school" on public.schools for select to authenticated using (id in (select public.my_school_ids()));
create policy "Direction updates school" on public.schools for update to authenticated using (id in (select public.direction_school_ids())) with check (id in (select public.direction_school_ids()));

create policy "Own roles or direction" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or school_id in (select public.direction_school_ids()));

create policy "Members read members" on public.members for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages members" on public.members for all to authenticated
  using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));

-- Reference data: members read, direction writes
create policy "Members read years" on public.academic_years for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages years" on public.academic_years for all to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Members read classes" on public.classes for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages classes" on public.classes for all to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Members read subjects" on public.subjects for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages subjects" on public.subjects for all to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Members read assignments" on public.teacher_assignments for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages assignments" on public.teacher_assignments for all to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Members read fees" on public.fee_items for select to authenticated using (school_id in (select public.my_school_ids()));
create policy "Direction manages fees" on public.fee_items for all to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));

-- Students
create policy "Read students" on public.students for select to authenticated using (
  school_id in (select public.direction_school_ids())
  or id in (select public.teacher_student_ids())
  or id in (select public.parent_student_ids()));
create policy "Direction inserts students" on public.students for insert to authenticated with check (school_id in (select public.direction_school_ids()));
create policy "Direction updates students" on public.students for update to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Direction deletes students" on public.students for delete to authenticated using (school_id in (select public.direction_school_ids()));

create policy "Read enrollments" on public.enrollments for select to authenticated using (
  school_id in (select public.direction_school_ids())
  or class_id in (select public.teacher_class_ids())
  or student_id in (select public.parent_student_ids())
  or class_id in (select public.parent_class_ids()));
create policy "Direction inserts enrollments" on public.enrollments for insert to authenticated with check (school_id in (select public.direction_school_ids()));
create policy "Direction updates enrollments" on public.enrollments for update to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Direction deletes enrollments" on public.enrollments for delete to authenticated using (school_id in (select public.direction_school_ids()));

create policy "Read parent links" on public.parent_students for select to authenticated using (
  school_id in (select public.direction_school_ids()) or parent_id = (select auth.uid()));
create policy "Direction inserts links" on public.parent_students for insert to authenticated with check (school_id in (select public.direction_school_ids()));
create policy "Direction deletes links" on public.parent_students for delete to authenticated using (school_id in (select public.direction_school_ids()));

-- Grades (parents also read classmates' grades of their child's class, needed for ranking, without names)
create policy "Read grades" on public.grades for select to authenticated using (
  school_id in (select public.direction_school_ids())
  or subject_id in (select public.teacher_subject_ids())
  or enrollment_id in (select public.parent_enrollment_ids())
  or subject_id in (select s.id from public.subjects s where s.class_id in (select public.parent_class_ids())));
create policy "Write grades insert" on public.grades for insert to authenticated with check (
  school_id in (select public.direction_school_ids()) or subject_id in (select public.teacher_subject_ids()));
create policy "Write grades update" on public.grades for update to authenticated
  using (school_id in (select public.direction_school_ids()) or subject_id in (select public.teacher_subject_ids()))
  with check (school_id in (select public.direction_school_ids()) or subject_id in (select public.teacher_subject_ids()));
create policy "Direction deletes grades" on public.grades for delete to authenticated using (school_id in (select public.direction_school_ids()));

create policy "Read payments" on public.payments for select to authenticated using (
  school_id in (select public.direction_school_ids()) or enrollment_id in (select public.parent_enrollment_ids()));
create policy "Direction inserts payments" on public.payments for insert to authenticated with check (school_id in (select public.direction_school_ids()));
create policy "Direction updates payments" on public.payments for update to authenticated using (school_id in (select public.direction_school_ids())) with check (school_id in (select public.direction_school_ids()));
create policy "Direction deletes payments" on public.payments for delete to authenticated using (school_id in (select public.direction_school_ids()));

create policy "Read reminders" on public.reminders for select to authenticated using (
  school_id in (select public.direction_school_ids()) or student_id in (select public.parent_student_ids()));
create policy "Direction inserts reminders" on public.reminders for insert to authenticated with check (school_id in (select public.direction_school_ids()));
create policy "Update reminders" on public.reminders for update to authenticated
  using (school_id in (select public.direction_school_ids()) or student_id in (select public.parent_student_ids()))
  with check (school_id in (select public.direction_school_ids()) or student_id in (select public.parent_student_ids()));
create policy "Direction deletes reminders" on public.reminders for delete to authenticated using (school_id in (select public.direction_school_ids()));

-- Grade validation: subject and enrollment in same class/school, score <= max
create or replace function public.validate_grade() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; e record; mx numeric;
begin
  select * into s from public.subjects where id = new.subject_id;
  select * into e from public.enrollments where id = new.enrollment_id;
  if s.id is null or e.id is null or s.class_id <> e.class_id or s.school_id <> new.school_id or e.school_id <> new.school_id then
    raise exception 'Note invalide : élève et cours ne correspondent pas';
  end if;
  mx := case when new.period in ('EX1','EX2') then s.max_points * 2 else s.max_points end;
  if new.score > mx then raise exception 'La note dépasse le maximum (%)', mx; end if;
  new.updated_at := now();
  if new.entered_by is null then new.entered_by := auth.uid(); end if;
  return new;
end $$;
create trigger grades_validate before insert or update on public.grades for each row execute function public.validate_grade();

-- Payment: receipt number per school + consistency
create or replace function public.prepare_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer; f record; e record;
begin
  select * into f from public.fee_items where id = new.fee_item_id;
  select * into e from public.enrollments where id = new.enrollment_id;
  if f.id is null or e.id is null or f.school_id <> new.school_id or e.school_id <> new.school_id then
    raise exception 'Paiement invalide';
  end if;
  new.currency := f.currency;
  update public.schools set receipt_counter = receipt_counter + 1 where id = new.school_id returning receipt_counter into n;
  new.receipt_no := 'REC-' || lpad(n::text, 6, '0');
  if new.received_by is null then new.received_by := auth.uid(); end if;
  return new;
end $$;
create trigger payments_prepare before insert on public.payments for each row execute function public.prepare_payment();

-- Signup: a director creating a school
create or replace function public.handle_new_director() returns trigger
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if new.raw_user_meta_data ? 'school_name' and coalesce(new.raw_user_meta_data->>'school_name','') <> '' then
    insert into public.schools(name, city) values (new.raw_user_meta_data->>'school_name', new.raw_user_meta_data->>'city') returning id into sid;
    insert into public.user_roles(user_id, school_id, role) values (new.id, sid, 'direction');
    insert into public.members(school_id, user_id, full_name, login) values (sid, new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), new.email);
  end if;
  return new;
end $$;
create trigger on_auth_user_created_director after insert on auth.users for each row execute function public.handle_new_director();
