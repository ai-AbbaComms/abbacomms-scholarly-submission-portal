-- A8 Re-verification Fix:
-- 1. Guarantee fee columns + update_programme_fee + update_programme_settings + get_admin_programme_settings exist cleanly
-- 2. Enforce exact official 4 AICIC tracks & exact official 7 AJIC focus areas (Education & Sustainability are cross-cutting themes, NOT separate focus areas)
-- 3. Enforce exact official AICIC categories (Full paper, Short paper, Extended abstract) & AJIC categories (Research article, Review paper, Case study, Policy brief)
-- 4. Enforce AICIC deadline 2027-03-31 23:59 WAT & AJIC rolling intake (null)

alter table public.programme_settings
  add column if not exists fee_required boolean not null default false,
  add column if not exists submission_fee_kobo bigint not null default 0 check (submission_fee_kobo >= 0),
  add column if not exists currency text not null default 'NGN' check (currency in ('NGN', 'USD')),
  add column if not exists schedule jsonb not null default '[]'::jsonb;

-- 1. Exact official 4 AICIC tracks
update public.tracks
set active = false
where programme_code = 'AICIC'
  and name not in (
    'Innovation, Technology & Society',
    'Strategic Communication & Policy',
    'Digital Inclusion & Emerging Technologies',
    'AI, Sustainability, Education & Global Development'
  );

insert into public.tracks (programme_code, name, active) values
  ('AICIC', 'Innovation, Technology & Society', true),
  ('AICIC', 'Strategic Communication & Policy', true),
  ('AICIC', 'Digital Inclusion & Emerging Technologies', true),
  ('AICIC', 'AI, Sustainability, Education & Global Development', true)
on conflict (programme_code, name) do update set active = true;

-- 2. Exact official 7 AJIC focus areas (Education & Sustainability are cross-cutting themes, NOT separate focus areas)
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

insert into public.tracks (programme_code, name, active) values
  ('AJIC', 'Strategic Communication', true),
  ('AJIC', 'AI and Society', true),
  ('AJIC', 'Digital Inclusion', true),
  ('AJIC', 'Innovation for Development', true),
  ('AJIC', 'Media and Storytelling', true),
  ('AJIC', 'Policy, Governance and Impact', true),
  ('AJIC', 'Emerging Technologies', true)
on conflict (programme_code, name) do update set active = true;

-- 3. Delete any unreferenced inactive legacy tracks (preserve FK-referenced legacy tracks as paused)
delete from public.tracks t
where t.active = false
  and not exists (select 1 from public.submissions s where s.track_id = t.id)
  and not exists (select 1 from public.programme_roles pr where pr.track_id = t.id);

-- 4. Set official deadlines, categories, and review policy in programme_settings
insert into public.programme_settings (programme_code, timezone, deadline_at, categories, review_policy, updated_at)
values (
  'AICIC',
  'Africa/Lagos',
  '2027-03-31T23:59:00+01:00'::timestamptz,
  '["Full paper", "Short paper", "Extended abstract"]'::jsonb,
  '{"target": 2, "thirdReview": "chair-requested", "anonymity": "Double-anonymous", "criteria": ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]}'::jsonb,
  now()
)
on conflict (programme_code) do update set
  deadline_at = '2027-03-31T23:59:00+01:00'::timestamptz,
  categories = '["Full paper", "Short paper", "Extended abstract"]'::jsonb,
  review_policy = jsonb_set(coalesce(public.programme_settings.review_policy, '{}'::jsonb), '{anonymity}', '"Double-anonymous"'::jsonb, true),
  updated_at = now();

insert into public.programme_settings (programme_code, timezone, deadline_at, categories, review_policy, updated_at)
values (
  'AJIC',
  'Africa/Lagos',
  null,
  '["Research article", "Review paper", "Case study", "Policy brief"]'::jsonb,
  '{"target": 2, "thirdReview": "editor-requested", "anonymity": "Double-anonymous", "criteria": ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]}'::jsonb,
  now()
)
on conflict (programme_code) do update set
  deadline_at = null,
  categories = '["Research article", "Review paper", "Case study", "Policy brief"]'::jsonb,
  review_policy = jsonb_set(coalesce(public.programme_settings.review_policy, '{}'::jsonb), '{anonymity}', '"Double-anonymous"'::jsonb, true),
  schedule = '[
    {"label": "Publication schedule", "date": "Twice annually · April Issue & October Issue", "iso": null},
    {"label": "Manuscript intake", "date": "Open year-round (rolling)", "iso": null}
  ]'::jsonb,
  updated_at = now();

-- 5. Admin-only RPC to reliably read all programme_settings rows (never loads empty)
create or replace function public.get_admin_programme_settings()
returns table (
  programme_code text,
  deadline_at timestamptz,
  categories jsonb,
  review_policy jsonb,
  notification_templates jsonb,
  fee_required boolean,
  submission_fee_kobo bigint,
  currency text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if not (
    public.has_programme_role('AICIC', array['admin'])
    or public.has_programme_role('AJIC', array['admin'])
  ) then
    raise exception 'Administrator access required.';
  end if;

  return query
  select
    ps.programme_code,
    ps.deadline_at,
    ps.categories,
    ps.review_policy,
    ps.notification_templates,
    ps.fee_required,
    ps.submission_fee_kobo,
    ps.currency
  from public.programme_settings ps
  order by ps.programme_code;
end;
$$;

-- 6. Ensure update_programme_settings and update_programme_fee exist cleanly with zero missing helper calls
create or replace function public.update_programme_settings(
  p_programme text,
  p_deadline_at timestamptz,
  p_categories jsonb,
  p_review_policy jsonb,
  p_notification_templates jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['admin']) then
    raise exception 'Administrator role for % is required.', p_programme;
  end if;

  insert into public.programme_settings (programme_code, deadline_at, categories, review_policy, notification_templates, updated_by, updated_at)
  values (p_programme, p_deadline_at, p_categories, p_review_policy, p_notification_templates, v_uid, now())
  on conflict (programme_code) do update set
    deadline_at = excluded.deadline_at,
    categories = excluded.categories,
    review_policy = excluded.review_policy,
    notification_templates = excluded.notification_templates,
    updated_by = v_uid,
    updated_at = now();

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, p_programme, 'settings.updated', jsonb_build_object('deadline_at', p_deadline_at, 'categories', p_categories));
end;
$$;

create or replace function public.update_programme_fee(
  p_programme text,
  p_fee_required boolean,
  p_submission_fee_kobo bigint,
  p_currency text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['admin']) then
    raise exception 'Administrator role required.';
  end if;
  if p_submission_fee_kobo < 0 then raise exception 'Fee cannot be negative.'; end if;

  update public.programme_settings
  set fee_required = p_fee_required,
      submission_fee_kobo = p_submission_fee_kobo,
      currency = p_currency,
      updated_by = v_uid,
      updated_at = now()
  where programme_code = p_programme;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, p_programme, 'settings.fee_updated',
    jsonb_build_object('fee_required', p_fee_required, 'amount_kobo', p_submission_fee_kobo, 'currency', p_currency));
end;
$$;

revoke all on function
  public.get_admin_programme_settings(),
  public.update_programme_settings(text, timestamptz, jsonb, jsonb, jsonb),
  public.update_programme_fee(text, boolean, bigint, text)
from public, anon;

grant execute on function
  public.get_admin_programme_settings(),
  public.update_programme_settings(text, timestamptz, jsonb, jsonb, jsonb),
  public.update_programme_fee(text, boolean, bigint, text)
to authenticated;

-- 7. Verification output: confirm exact official active tracks, categories, and deadlines
select
  ps.programme_code,
  ps.deadline_at,
  ps.categories,
  (select count(*) from public.tracks t where t.programme_code = ps.programme_code and t.active = true) as active_tracks,
  (select string_agg(t.name, ' | ' order by t.name) from public.tracks t where t.programme_code = ps.programme_code and t.active = true) as active_track_names,
  (select count(*) from public.tracks t where t.programme_code = ps.programme_code and t.active = false) as paused_legacy_tracks
from public.programme_settings ps
order by ps.programme_code;
