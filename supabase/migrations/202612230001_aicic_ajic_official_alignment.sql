-- WP 1: Official AICIC 2027 & AJIC Alignment (Tracks, Approved 2027 Schedule, Policies)
-- Apply after 202612220004_author_only_default_role.sql

alter table public.programme_settings
  add column if not exists schedule jsonb not null default '[]'::jsonb;

-- Pause legacy starter AICIC tracks so existing submissions remain intact while only official tracks appear for new intake
update public.tracks
set active = false
where programme_code = 'AICIC'
  and name not in (
    'Innovation, Technology & Society',
    'Strategic Communication & Policy',
    'Digital Inclusion & Emerging Technologies',
    'AI, Sustainability, Education & Global Development'
  );

-- Seed/activate the 4 official AICIC 2027 tracks
insert into public.tracks (programme_code, name, active) values
  ('AICIC', 'Innovation, Technology & Society', true),
  ('AICIC', 'Strategic Communication & Policy', true),
  ('AICIC', 'Digital Inclusion & Emerging Technologies', true),
  ('AICIC', 'AI, Sustainability, Education & Global Development', true)
on conflict (programme_code, name) do update set active = true;

-- Pause legacy starter AJIC subject areas and activate official AJIC focus areas
update public.tracks
set active = false
where programme_code = 'AJIC'
  and name not in (
    'Artificial Intelligence & Society',
    'Digital Inclusion & Transformation',
    'Media Integrity & Journalism',
    'Responsible Innovation',
    'Strategic Communication & Policy'
  );

insert into public.tracks (programme_code, name, active) values
  ('AJIC', 'Artificial Intelligence & Society', true),
  ('AJIC', 'Digital Inclusion & Transformation', true),
  ('AJIC', 'Media Integrity & Journalism', true),
  ('AJIC', 'Responsible Innovation', true),
  ('AJIC', 'Strategic Communication & Policy', true)
on conflict (programme_code, name) do update set active = true;

-- Update official AICIC 2027 deadline (31 March 2027, 23:59 WAT) and approved 6-milestone schedule
update public.programme_settings
set deadline_at = '2027-03-31T23:59:00+01:00'::timestamptz,
    schedule = '[
      {"label": "Submission opens", "date": "16 January 2027", "iso": "2027-01-16T00:00:00+01:00"},
      {"label": "Submission deadline", "date": "31 March 2027", "iso": "2027-03-31T23:59:00+01:00"},
      {"label": "Decision notifications", "date": "30 April 2027", "iso": "2027-04-30T17:00:00+01:00"},
      {"label": "Final manuscript deadline", "date": "31 May 2027", "iso": "2027-05-31T23:59:00+01:00"},
      {"label": "Registration closes", "date": "30 June 2027", "iso": "2027-06-30T23:59:00+01:00"},
      {"label": "Conference (Fully Virtual)", "date": "14–15 August 2027", "iso": "2027-08-14T09:00:00+01:00"}
    ]'::jsonb,
    updated_at = now()
where programme_code = 'AICIC';

-- Update AJIC schedule metadata (April & October issues, year-round rolling intake)
update public.programme_settings
set schedule = '[
      {"label": "Manuscript intake", "date": "Open year-round (rolling)", "iso": null},
      {"label": "Spring issue publication", "date": "April (Annual)", "iso": null},
      {"label": "Autumn issue publication", "date": "October (Annual)", "iso": null}
    ]'::jsonb,
    updated_at = now()
where programme_code = 'AJIC';

-- Update get_public_programme_info to include schedule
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

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]'::jsonb)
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
