-- A8: Single Source of Truth for AICIC & AJIC Tracks, Focus Areas, Categories, and Deadlines
-- Preserves any legacy track referenced by existing submissions/roles (marked paused), deletes unreferenced legacy duplicates,
-- and activates ONLY the official 4 AICIC tracks + official 7 AJIC focus areas.

-- 1. Pause all non-official AICIC tracks and activate the exact 4 official AICIC 2027 tracks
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

-- 2. Pause all non-official AJIC tracks and activate the exact 7 official AJIC focus areas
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

-- 3. Safely delete unreferenced inactive legacy tracks (never breaks existing submission or role references)
delete from public.tracks t
where t.active = false
  and not exists (select 1 from public.submissions s where s.track_id = t.id)
  and not exists (select 1 from public.programme_roles pr where pr.track_id = t.id);

-- 4. Reconcile official AICIC & AJIC deadlines, categories, and review policy in programme_settings
update public.programme_settings
set deadline_at = '2027-03-31T23:59:00+01:00'::timestamptz,
    categories = '["Full paper", "Short paper", "Extended abstract"]'::jsonb,
    review_policy = jsonb_set(
      coalesce(review_policy, '{}'::jsonb),
      '{anonymity}',
      '"Double-anonymous"'::jsonb,
      true
    ),
    updated_at = now()
where programme_code = 'AICIC';

update public.programme_settings
set deadline_at = null,
    categories = '["Research article", "Review paper", "Case study", "Policy brief"]'::jsonb,
    review_policy = jsonb_set(
      coalesce(review_policy, '{}'::jsonb),
      '{anonymity}',
      '"Double-anonymous"'::jsonb,
      true
    ),
    schedule = '[
      {"label": "Publication schedule", "date": "Twice annually · April Issue & October Issue", "iso": null},
      {"label": "Manuscript intake", "date": "Open year-round (rolling)", "iso": null}
    ]'::jsonb,
    updated_at = now()
where programme_code = 'AJIC';

-- 5. Return verification counts so Admin can confirm exact active/paused totals immediately
select
  programme_code,
  count(*) filter (where active = true) as active_tracks,
  count(*) filter (where active = false) as paused_legacy_tracks
from public.tracks
group by programme_code
order by programme_code;
