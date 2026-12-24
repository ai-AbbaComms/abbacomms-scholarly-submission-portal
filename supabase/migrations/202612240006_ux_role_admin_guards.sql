-- Migration: 202612240006_ux_role_admin_guards.sql
-- Description: Move People admin self-guard and last-active-admin lockout guards directly into suspend_programme_role and revoke_programme_role RPCs

-- 1. Update suspend_programme_role RPC
create or replace function public.suspend_programme_role(p_role_id uuid, p_suspend boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role record;
  v_active_admins integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_role from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;

  if not public.has_programme_role(v_role.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_role.programme_code;
  end if;

  -- Serialize admin role modifications per programme to eliminate concurrency race conditions
  perform pg_advisory_xact_lock(hashtext('programme_admin_lock_' || v_role.programme_code));

  -- Enforce self-suspension guard
  if v_role.user_id = v_uid and v_role.role = 'admin' and p_suspend then
    raise exception 'Administrators cannot suspend their own admin role.';
  end if;

  -- Enforce last-active-admin lockout guard (only when target is currently active)
  if v_role.role = 'admin' and p_suspend and v_role.suspended_at is null then
    select count(*) into v_active_admins
    from public.programme_roles
    where programme_code = v_role.programme_code
      and role = 'admin'
      and suspended_at is null;

    if v_active_admins <= 1 then
      raise exception 'Cannot suspend the last active administrator for %.', v_role.programme_code;
    end if;
  end if;

  update public.programme_roles
  set suspended_at = case when p_suspend then now() else null end
  where id = p_role_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid,
    v_role.programme_code,
    case when p_suspend then 'role.suspended' else 'role.resumed' end,
    jsonb_build_object('role_id', p_role_id, 'target_user_id', v_role.user_id, 'role', v_role.role)
  );
end;
$$;

revoke all on function public.suspend_programme_role(uuid, boolean) from public, anon;
grant execute on function public.suspend_programme_role(uuid, boolean) to authenticated;

-- 2. Update revoke_programme_role RPC
create or replace function public.revoke_programme_role(p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
  v_active_admins integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_row from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;

  if not public.has_programme_role(v_row.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_row.programme_code;
  end if;

  -- Serialize admin role modifications per programme to eliminate concurrency race conditions
  perform pg_advisory_xact_lock(hashtext('programme_admin_lock_' || v_row.programme_code));

  -- Enforce self-revocation guard
  if v_row.user_id = v_uid and v_row.role = 'admin' then
    raise exception 'Administrators cannot revoke their own admin role.';
  end if;

  -- Enforce last-active-admin lockout guard (only when target is currently active; revoking suspended admin does not reduce active count)
  if v_row.role = 'admin' and v_row.suspended_at is null then
    select count(*) into v_active_admins
    from public.programme_roles
    where programme_code = v_row.programme_code
      and role = 'admin'
      and suspended_at is null;

    if v_active_admins <= 1 then
      raise exception 'Cannot revoke the last active administrator for %.', v_row.programme_code;
    end if;
  end if;

  delete from public.programme_roles where id = p_role_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid,
    v_row.programme_code,
    'role.revoked',
    jsonb_build_object('target_user_id', v_row.user_id, 'role', v_row.role)
  );
end;
$$;

revoke all on function public.revoke_programme_role(uuid) from public, anon;
grant execute on function public.revoke_programme_role(uuid) to authenticated;
