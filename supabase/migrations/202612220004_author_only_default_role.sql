-- Phase 4: Default new accounts to Author role only (Reviewer, Chair, Editor, Admin granted solely by Admin)
-- Apply after 202612220003_payments_and_security.sql

create or replace function public.provision_new_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_name text;
begin
  account_name := left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 120);
  if account_name = '' then
    account_name := left(split_part(coalesce(new.email, ''), '@', 1), 120);
  end if;
  if account_name = '' then
    account_name := 'Researcher';
  end if;

  insert into public.profiles (user_id, display_name)
  values (new.id, account_name)
  on conflict (user_id) do nothing;

  -- New accounts receive ONLY Author access by default.
  -- Reviewer, Track Chair, Journal Editor, and Administrator roles are assigned explicitly by an Administrator.
  insert into public.programme_roles (user_id, programme_code, role)
  values
    (new.id, 'AICIC', 'author'),
    (new.id, 'AJIC', 'author')
  on conflict do nothing;

  return new;
end;
$$;

-- Remove auto-provisioned reviewer roles (where granted_by is null) from non-admin accounts
delete from public.programme_roles pr
where pr.role = 'reviewer'
  and pr.granted_by is null
  and not exists (
    select 1 from public.programme_roles adm
    where adm.user_id = pr.user_id and adm.role = 'admin'
  );
