-- Provision profile and low-privilege member roles for a newly confirmed account.
-- Role choices from signup metadata are intentionally ignored; staff roles must
-- be granted by an administrator through a separate controlled workflow.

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
    account_name := 'New account';
  end if;

  insert into public.profiles (user_id, display_name)
  values (new.id, account_name)
  on conflict (user_id) do nothing;

  insert into public.programme_roles (user_id, programme_code, role)
  select new.id, programme_code, role_name
  from (values ('AICIC'), ('AJIC')) as programmes(programme_code)
  cross join (values ('author'), ('reviewer')) as member_roles(role_name)
  on conflict do nothing;

  return new;
end;
$$;

revoke all on function public.provision_new_account() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_provision_portal_account on auth.users;
create trigger on_auth_user_created_provision_portal_account
after insert on auth.users
for each row execute function public.provision_new_account();
