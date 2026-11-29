-- Paiement renvoyé par la file hors connexion (même id) : on l'ignore AVANT de prendre un numéro
-- de reçu. Sans cela, le compteur avançait quand même et la numérotation des reçus avait des trous.
create or replace function public.prepare_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer; f record; e record;
begin
  if exists (select 1 from public.payments where id = new.id) then
    return null;
  end if;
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
