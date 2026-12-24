-- A12: Official Taxonomy Alignment & Admin Reconciliation Migration
-- 1. Enforce exact official 4 AICIC academic tracks and 7 AJIC focus areas
--    (Deactivates and cleans up all legacy/style tracks such as Business/Economics, Education, Health, Law/Governance, Media/Communication, Science/Technology)
-- 2. Guarantee display_order column on public.tracks
-- 3. Guarantee suspended_at column and Journal Editor section assignment on public.programme_roles
-- 4. Recreate/update reorder_track, suspend_programme_role, grant_programme_role, has_programme_role, list_portal_users, and get_public_programme_info RPCs

-- 1. Schema Extensions
alter table public.tracks
  add column if not exists display_order integer not null default 0;

alter table public.programme_roles
  add column if not exists suspended_at timestamptz default null;

-- Allow Journal Editor track/section assignment in programme_roles
alter table public.programme_roles drop constraint if exists programme_roles_check;
alter table public.programme_roles drop constraint if exists programme_roles_track_role_check;
alter table public.programme_roles add constraint programme_roles_track_role_check
  check ((role = 'chair' and track_id is not null) or (role in ('chair', 'editor')) or (role not in ('chair', 'editor') and track_id is null));

-- 2. Taxonomy Enforcement — Deactivate ALL non-official tracks
-- AICIC: exactly 4 official tracks
update public.tracks
set active = false
where programme_code = 'AICIC'
  and name not in (
    'Innovation, Technology & Society',
    'Strategic Communication & Policy',
    'Digital Inclusion & Emerging Technologies',
    'AI, Sustainability, Education & Global Development'
  );

-- AJIC: exactly 7 official focus areas (Education & Sustainability are cross-cutting themes, NOT separate sections)
update public.tracks
set active = false
where programme_code = 'AJIC'
  and name not in (
    'Strategic Communication',
    'AI and Society',
    'Digital Inclusion',
    'Innovation for Development',
    'Media and Storytelling',
    'Policy, Governance and Impact',
    'Emerging Technologies'
  );

-- Specifically ensure any legacy style sections are deactivated
update public.tracks
set active = false
where name in (
  'Business/Economics', 'Business & Economics',
  'Education',
  'Health',
  'Law/Governance', 'Law & Governance',
  'Media/Communication', 'Media & Communication',
  'Science/Technology', 'Science & Technology',
  'Sustainability'
);

-- 3. Insert / Reactivate official tracks with sequential display_order
insert into public.tracks (programme_code, name, active, display_order) values
  ('AICIC', 'Innovation, Technology & Society', true, 1),
  ('AICIC', 'Strategic Communication & Policy', true, 2),
  ('AICIC', 'Digital Inclusion & Emerging Technologies', true, 3),
  ('AICIC', 'AI, Sustainability, Education & Global Development', true, 4)
on conflict (programme_code, name) do update
  set active = true, display_order = excluded.display_order;

insert into public.tracks (programme_code, name, active, display_order) values
  ('AJIC', 'Strategic Communication', true, 1),
  ('AJIC', 'AI and Society', true, 2),
  ('AJIC', 'Digital Inclusion', true, 3),
  ('AJIC', 'Innovation for Development', true, 4),
  ('AJIC', 'Media and Storytelling', true, 5),
  ('AJIC', 'Policy, Governance and Impact', true, 6),
  ('AJIC', 'Emerging Technologies', true, 7)
on conflict (programme_code, name) do update
  set active = true, display_order = excluded.display_order;

-- 4. Safely purge unreferenced inactive legacy tracks
delete from public.tracks t
where t.active = false
  and not exists (select 1 from public.submissions s where s.track_id = t.id)
  and not exists (select 1 from public.programme_roles pr where pr.track_id = t.id);

-- 5. reorder_track RPC (updates display_order with admin check)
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

-- 6. suspend_programme_role RPC (toggles suspended_at with audit logging)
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

-- 7. has_programme_role (requires suspended_at is null)
create or replace function public.has_programme_role(p_programme text, p_roles text[], p_track uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.programme_roles r
    where r.user_id = (select auth.uid())
      and r.programme_code = p_programme
      and r.role = any(p_roles)
      and r.suspended_at is null
      and (r.track_id is null or p_track is null or r.track_id = p_track)
  );
$$;

-- 8. grant_programme_role (allows editor section assignment)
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

-- 9. list_portal_users (returns suspended status on roles)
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

-- 10. get_public_programme_info (returns tracks sorted by display_order then name)
create or replace function public.get_public_programme_info(p_programme text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prog record;
  v_settings record;
  v_tracks jsonb;
begin
  if p_programme not in ('AICIC', 'AJIC') then
    return null;
  end if;

  select code, name, active into v_prog from public.programmes where code = p_programme;
  if not found or not v_prog.active then
    return null;
  end if;

  select timezone, deadline_at, categories, review_policy, schedule into v_settings
  from public.programme_settings where programme_code = p_programme;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by coalesce(display_order, 0), name), '[]'::jsonb)
  into v_tracks
  from public.tracks
  where programme_code = p_programme and active = true;

  return jsonb_build_object(
    'code', v_prog.code,
    'name', v_prog.name,
    'timezone', coalesce(v_settings.timezone, 'Africa/Lagos'),
    'deadline_at', v_settings.deadline_at,
    'categories', coalesce(v_settings.categories, '[]'::jsonb),
    'review_policy', coalesce(v_settings.review_policy, '{}'::jsonb),
    'schedule', coalesce(v_settings.schedule, '[]'::jsonb),
    'tracks', v_tracks
  );
end;
$$;

revoke all on function public.get_public_programme_info(text) from public;
grant execute on function public.get_public_programme_info(text) to anon, authenticated;
