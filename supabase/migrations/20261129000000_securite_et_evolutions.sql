-- KMG École — 2e migration
-- 1. Isolation multi-écoles : toute référence (classe, année, cours, élève, enseignant, parent)
--    doit appartenir à la même école que la ligne écrite.
-- 2. Paiements : annulation motivée au lieu de suppression ; un paiement ne se modifie pas.
-- 3. Notes : la saisie la plus récente gagne (client_updated_at) ; périodes clôturables.
-- 4. Classes : niveau et section. 5. Rappels : canal et date d'envoi ; un parent ne peut
--    que marquer un rappel comme lu.

------------------------------------------------------------------------------------------
-- 1. Isolation multi-écoles
------------------------------------------------------------------------------------------
create or replace function public.school_of(_table text, _id uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare sid uuid;
begin
  if _id is null then return null; end if;
  execute format('select school_id from public.%I where id = $1', _table) into sid using _id;
  return sid;
end $$;
revoke execute on function public.school_of(text, uuid) from public, anon, authenticated;

create or replace function public.has_role_in(_user uuid, _school uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user and school_id = _school and role = _role)
$$;
revoke execute on function public.has_role_in(uuid, uuid, public.app_role) from public, anon, authenticated;

create or replace function public.check_same_school() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bad text := null;
  cls record;
  subj record;
begin
  if tg_table_name = 'classes' then
    if public.school_of('academic_years', new.year_id) is distinct from new.school_id then bad := 'année'; end if;

  elsif tg_table_name = 'subjects' then
    if public.school_of('classes', new.class_id) is distinct from new.school_id then bad := 'classe'; end if;

  elsif tg_table_name = 'teacher_assignments' then
    select * into subj from public.subjects where id = new.subject_id;
    if public.school_of('classes', new.class_id) is distinct from new.school_id then bad := 'classe';
    elsif subj.id is null or subj.school_id <> new.school_id or subj.class_id <> new.class_id then bad := 'cours';
    elsif not public.has_role_in(new.teacher_id, new.school_id, 'enseignant') then bad := 'enseignant';
    end if;

  elsif tg_table_name = 'enrollments' then
    select * into cls from public.classes where id = new.class_id;
    if public.school_of('students', new.student_id) is distinct from new.school_id then bad := 'élève';
    elsif cls.id is null or cls.school_id <> new.school_id then bad := 'classe';
    elsif cls.year_id <> new.year_id then bad := 'année';
    end if;

  elsif tg_table_name = 'parent_students' then
    if public.school_of('students', new.student_id) is distinct from new.school_id then bad := 'élève';
    elsif not public.has_role_in(new.parent_id, new.school_id, 'parent') then bad := 'parent';
    end if;

  elsif tg_table_name = 'fee_items' then
    select * into cls from public.classes where id = new.class_id;
    if cls.id is null or cls.school_id <> new.school_id then bad := 'classe';
    elsif cls.year_id <> new.year_id then bad := 'année';
    end if;

  elsif tg_table_name = 'reminders' then
    if public.school_of('students', new.student_id) is distinct from new.school_id then bad := 'élève'; end if;

  elsif tg_table_name = 'grade_locks' then
    if public.school_of('classes', new.class_id) is distinct from new.school_id then bad := 'classe'; end if;
  end if;

  if bad is not null then
    raise exception 'Référence invalide (%) : elle n''appartient pas à cette école', bad using errcode = '23514';
  end if;
  return new;
end $$;

create trigger classes_same_school before insert or update on public.classes
  for each row execute function public.check_same_school();
create trigger subjects_same_school before insert or update on public.subjects
  for each row execute function public.check_same_school();
create trigger teacher_assignments_same_school before insert or update on public.teacher_assignments
  for each row execute function public.check_same_school();
create trigger enrollments_same_school before insert or update on public.enrollments
  for each row execute function public.check_same_school();
create trigger parent_students_same_school before insert or update on public.parent_students
  for each row execute function public.check_same_school();
create trigger fee_items_same_school before insert or update on public.fee_items
  for each row execute function public.check_same_school();
create trigger reminders_same_school before insert or update on public.reminders
  for each row execute function public.check_same_school();

------------------------------------------------------------------------------------------
-- 2. Paiements : annulation au lieu de suppression
------------------------------------------------------------------------------------------
alter table public.payments
  add column cancelled_at timestamptz,
  add column cancel_reason text,
  add column cancelled_by uuid;

drop policy "Direction deletes payments" on public.payments;
revoke delete on public.payments from authenticated;

-- Supprimer une inscription ou un élève ne doit plus effacer ses paiements.
alter table public.payments drop constraint payments_enrollment_id_fkey;
alter table public.payments add constraint payments_enrollment_id_fkey
  foreign key (enrollment_id) references public.enrollments(id) on delete restrict;

-- Le frais doit être celui de la classe et de l'année de l'élève (en plus des contrôles existants).
create or replace function public.prepare_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer; f record; e record;
begin
  select * into f from public.fee_items where id = new.fee_item_id;
  select * into e from public.enrollments where id = new.enrollment_id;
  if f.id is null or e.id is null or f.school_id <> new.school_id or e.school_id <> new.school_id
     or f.class_id <> e.class_id or f.year_id <> e.year_id then
    raise exception 'Paiement invalide : ce frais ne concerne pas la classe de l''élève';
  end if;
  new.currency := f.currency;
  new.cancelled_at := null; new.cancel_reason := null; new.cancelled_by := null;
  update public.schools set receipt_counter = receipt_counter + 1 where id = new.school_id returning receipt_counter into n;
  new.receipt_no := 'REC-' || lpad(n::text, 6, '0');
  if new.received_by is null then new.received_by := auth.uid(); end if;
  return new;
end $$;

-- Seule l'annulation (avec motif) est permise après coup ; elle est définitive.
create or replace function public.guard_payment_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.cancelled_at is not null then
    raise exception 'Ce paiement est déjà annulé';
  end if;
  if (new.school_id, new.enrollment_id, new.fee_item_id, new.amount, new.currency, new.paid_at, new.method,
      new.receipt_no, new.received_by, new.created_at)
     is distinct from
     (old.school_id, old.enrollment_id, old.fee_item_id, old.amount, old.currency, old.paid_at, old.method,
      old.receipt_no, old.received_by, old.created_at) then
    raise exception 'Un paiement enregistré ne se modifie pas : annulez-le puis saisissez-en un nouveau';
  end if;
  if new.cancelled_at is not null then
    if coalesce(btrim(new.cancel_reason), '') = '' then
      raise exception 'Le motif d''annulation est obligatoire';
    end if;
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
  end if;
  return new;
end $$;
create trigger payments_guard_update before update on public.payments
  for each row execute function public.guard_payment_update();

------------------------------------------------------------------------------------------
-- 3. Notes : dernière saisie gagnante et périodes clôturées
------------------------------------------------------------------------------------------
alter table public.grades add column client_updated_at timestamptz;

-- Nommé « grades_a_… » pour passer avant grades_validate (ordre alphabétique des déclencheurs).
-- Une saisie hors connexion plus ancienne que la valeur en base est ignorée sans erreur.
create or replace function public.grades_last_write_wins() returns trigger
language plpgsql as $$
begin
  if new.client_updated_at is not null and old.client_updated_at is not null
     and new.client_updated_at < old.client_updated_at then
    return null;
  end if;
  return new;
end $$;
create trigger grades_a_last_write_wins before update on public.grades
  for each row execute function public.grades_last_write_wins();

create table public.grade_locks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  period text not null check (period in ('P1','P2','EX1','P3','P4','EX2')),
  locked_at timestamptz not null default now(),
  locked_by uuid default auth.uid(),
  unique (class_id, period)
);
create index grade_locks_school_idx on public.grade_locks(school_id);

grant select, insert, delete on public.grade_locks to authenticated;
grant all on public.grade_locks to service_role;
alter table public.grade_locks enable row level security;
create policy "Members read locks" on public.grade_locks for select to authenticated
  using (school_id in (select public.my_school_ids()));
create policy "Direction locks periods" on public.grade_locks for insert to authenticated
  with check (school_id in (select public.direction_school_ids()));
create policy "Direction unlocks periods" on public.grade_locks for delete to authenticated
  using (school_id in (select public.direction_school_ids()));
create trigger grade_locks_same_school before insert or update on public.grade_locks
  for each row execute function public.check_same_school();

create or replace function public.validate_grade() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; e record; mx numeric;
begin
  select * into s from public.subjects where id = new.subject_id;
  select * into e from public.enrollments where id = new.enrollment_id;
  if s.id is null or e.id is null or s.class_id <> e.class_id or s.school_id <> new.school_id or e.school_id <> new.school_id then
    raise exception 'Note invalide : élève et cours ne correspondent pas';
  end if;
  if exists (select 1 from public.grade_locks l where l.class_id = e.class_id and l.period = new.period)
     or (tg_op = 'UPDATE' and exists (
       select 1 from public.grade_locks l join public.enrollments oe on oe.class_id = l.class_id
       where oe.id = old.enrollment_id and l.period = old.period)) then
    raise exception 'Période % clôturée pour cette classe : demandez à la direction de la rouvrir', new.period;
  end if;
  mx := case when new.period in ('EX1','EX2') then s.max_points * 2 else s.max_points end;
  if new.score > mx then raise exception 'La note dépasse le maximum (%)', mx; end if;
  new.updated_at := now();
  if new.entered_by is null then new.entered_by := auth.uid(); end if;
  return new;
end $$;

------------------------------------------------------------------------------------------
-- 4. Classes : niveau et section
------------------------------------------------------------------------------------------
alter table public.classes add column level text, add column section text;

------------------------------------------------------------------------------------------
-- 5. Rappels : canal, date d'envoi ; le parent ne fait que marquer « lu »
------------------------------------------------------------------------------------------
alter table public.reminders
  add column channel text not null default 'app' check (channel in ('app')),
  add column sent_at timestamptz not null default now();

create or replace function public.guard_reminder_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Service role (no user) and direction may change anything.
  if auth.uid() is null or new.school_id in (select public.direction_school_ids()) then return new; end if;
  if (new.school_id, new.student_id, new.message, new.created_by, new.created_at, new.channel, new.sent_at)
     is distinct from
     (old.school_id, old.student_id, old.message, old.created_by, old.created_at, old.channel, old.sent_at) then
    raise exception 'Un parent peut seulement marquer un rappel comme lu';
  end if;
  return new;
end $$;
create trigger reminders_guard_update before update on public.reminders
  for each row execute function public.guard_reminder_update();
