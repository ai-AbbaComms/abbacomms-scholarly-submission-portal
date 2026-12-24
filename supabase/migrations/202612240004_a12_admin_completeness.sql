-- A12: Admin Completeness Migration
-- 1. Extend programme_roles: add suspended_at and allow track_id for Journal Editor section assignment
-- 2. Update has_programme_role to respect active (non-suspended) status
-- 3. Add suspend_programme_role RPC
-- 4. Add display_order column to public.tracks
-- 5. Seed default notification templates for AICIC and AJIC in programme_settings

-- 1. Extend programme_roles
alter table public.programme_roles
  add column if not exists suspended_at timestamptz default null;

-- Relax track_id constraint to permit Journal Editor track/section assignment
alter table public.programme_roles drop constraint if exists programme_roles_check;
alter table public.programme_roles drop constraint if exists programme_roles_track_role_check;
alter table public.programme_roles add constraint programme_roles_track_role_check
  check ((role = 'chair' and track_id is not null) or (role in ('chair', 'editor')) or (role not in ('chair', 'editor') and track_id is null));

-- 2. Update has_programme_role to require non-suspended status
create or replace function public.has_programme_role(p_programme text, p_roles text[], p_track uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.programme_roles r
    where r.user_id = (select auth.uid())
      and r.programme_code = p_programme
      and r.role = any(p_roles)
      and r.suspended_at is null
      and (r.track_id is null or p_track is null or r.track_id = p_track)
  );
$$;

-- 3. Suspend / resume programme role RPC
create or replace function public.suspend_programme_role(p_role_id uuid, p_suspend boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_role from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;

  if not public.has_programme_role(v_role.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_role.programme_code;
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

-- 4. Update grant_programme_role to support section assignment for editors
create or replace function public.grant_programme_role(
  p_target_user_id uuid,
  p_programme text,
  p_role text,
  p_track_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['admin']) then
    raise exception 'Administrator role for % is required.', p_programme;
  end if;

  insert into public.programme_roles (user_id, programme_code, role, track_id, granted_by, suspended_at)
  values (
    p_target_user_id,
    p_programme,
    p_role,
    case when p_role in ('chair', 'editor') then p_track_id else null end,
    v_uid,
    null
  )
  on conflict do nothing
  returning id into v_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid,
    p_programme,
    'role.granted',
    jsonb_build_object('target_user_id', p_target_user_id, 'role', p_role, 'track_id', p_track_id)
  );

  return v_id;
end;
$$;

revoke all on function public.grant_programme_role(uuid, text, text, uuid) from public, anon;
grant execute on function public.grant_programme_role(uuid, text, text, uuid) to authenticated;

-- 5. Add display_order column to tracks
alter table public.tracks
  add column if not exists display_order integer not null default 0;

-- 6. Populate default notification templates in programme_settings
update public.programme_settings
set notification_templates = coalesce(notification_templates, '{}'::jsonb) || jsonb_build_object(
  'decision_published', 'The Scientific & Technical Committee has concluded its review of your manuscript for AICIC 2027. Please sign in to your workspace to view the formal committee decision, chair recommendation, and reviewer feedback.',
  'submission_received', 'Thank you for your submission to AICIC 2027. Your manuscript has been registered and queued for completeness and scope screening.',
  'corrections_requested', 'Following initial screening, clarifications or corrections are requested before peer review can proceed. Please sign in to review screening feedback.',
  'reviewer_invited', 'You have been invited to serve as an independent peer reviewer for AICIC 2027. Please sign in to inspect the abstract, declare any conflict of interest, and accept or decline.'
)
where programme_code = 'AICIC'
  and (notification_templates->>'decision_published' is null or notification_templates->>'decision_published' = '');

update public.programme_settings
set notification_templates = coalesce(notification_templates, '{}'::jsonb) || jsonb_build_object(
  'decision_published', 'The Editorial Board has recorded a formal decision on your submission to the AbbaComms Journal of Innovation & Communication (AJIC). Please sign in to your workspace to view the editorial decision and reviewer feedback.',
  'submission_received', 'Thank you for your submission to AJIC. Your manuscript has been registered and queued for initial editorial screening.',
  'corrections_requested', 'Following editorial screening, corrections are requested before peer review can proceed. Please sign in to review editorial feedback.',
  'reviewer_invited', 'You have been invited to review an article submission for AJIC. Please sign in to review the abstract, complete the conflict-of-interest check, and accept or decline.',
  'ajic_invitation', 'Following successful presentation at AICIC 2027, you are invited to submit an extended journal version to AJIC for independent editorial review.'
)
where programme_code = 'AJIC'
  and (notification_templates->>'decision_published' is null or notification_templates->>'decision_published' = '');

-- 7. Add reorder_track RPC
create or replace function public.reorder_track(p_track_id uuid, p_direction text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_track record;
  v_delta integer := case when p_direction = 'up' then -1 else 1 end;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_track from public.tracks where id = p_track_id;
  if not found then raise exception 'Track not found.'; end if;
  if not public.has_programme_role(v_track.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_track.programme_code;
  end if;

  update public.tracks
  set display_order = coalesce(display_order, 0) + v_delta
  where id = p_track_id;
end;
$$;

revoke all on function public.reorder_track(uuid, text) from public, anon;
grant execute on function public.reorder_track(uuid, text) to authenticated;

-- 8. Update list_portal_users to include suspended status in roles
create or replace function public.list_portal_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not (public.has_programme_role('AICIC', array['admin']) or public.has_programme_role('AJIC', array['admin'])) then
    raise exception 'Administrator access required.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', u.id,
    'email', u.email,
    'display_name', coalesce(p.display_name, split_part(u.email, '@', 1)),
    'affiliation', p.affiliation,
    'country', p.country,
    'orcid', p.orcid,
    'created_at', u.created_at,
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pr.id,
        'programme_code', pr.programme_code,
        'role', pr.role,
        'track_id', pr.track_id,
        'track_name', t.name,
        'suspended', (pr.suspended_at is not null)
      ) order by pr.programme_code, pr.role)
      from public.programme_roles pr
      left join public.tracks t on t.id = pr.track_id
      where pr.user_id = u.id
    ), '[]'::jsonb)
  ) order by u.created_at desc), '[]'::jsonb)
  into v_result
  from auth.users u
  left join public.profiles p on p.user_id = u.id;

  return v_result;
end;
$$;

revoke all on function public.list_portal_users() from public, anon;
grant execute on function public.list_portal_users() to authenticated;

