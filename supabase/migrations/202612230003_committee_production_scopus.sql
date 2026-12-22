-- WP 4 & WP 5: Scientific & Technical Committee Role, Production Pipeline, Appeals/Retractions & Scopus Readiness
-- Apply after 202612230002_originality_and_duplicate_engine.sql

-- 1. Extend programme_roles to include 'committee' (AICIC) and 'production' (AICIC/AJIC)
alter table public.programme_roles drop constraint if exists programme_roles_role_check;
alter table public.programme_roles add constraint programme_roles_role_check
  check (role in ('author', 'reviewer', 'chair', 'editor', 'committee', 'production', 'admin'));

alter table public.programme_roles drop constraint if exists programme_roles_check2;
alter table public.programme_roles add constraint programme_roles_committee_programme_check
  check (role <> 'committee' or programme_code = 'AICIC');

-- Update can_access_submission to include committee and production roles
create or replace function public.can_access_submission(p_submission uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submissions s
    where s.id = p_submission and (
      exists (select 1 from public.submission_authors a where a.submission_id = s.id and a.user_id = (select auth.uid()))
      or public.has_programme_role(s.programme_code, array['admin', 'editor', 'committee'], s.track_id)
      or public.has_programme_role(s.programme_code, array['chair'], s.track_id)
      or (
        s.stage in ('Accepted', 'Final files received')
        and public.has_programme_role(s.programme_code, array['production'])
      )
      or exists (
        select 1 from public.reviewer_assignments ra
        where ra.submission_id = s.id and ra.reviewer_id = (select auth.uid()) and ra.response = 'Accepted'
      )
    )
  );
$$;

-- Update similarity_flags policy to include committee & production
drop policy if exists similarity_flags_read_staff on public.similarity_flags;
create policy similarity_flags_read_staff on public.similarity_flags
for select to authenticated using (
  exists (
    select 1 from public.submissions s
    where s.id = submission_id
      and public.has_programme_role(s.programme_code, array['chair', 'editor', 'committee', 'production', 'admin'], s.track_id)
  )
);

-- Update record_final_decision to allow AICIC Committee (or Admin) to record formal AICIC decisions
create or replace function public.record_final_decision(
  p_submission_id uuid,
  p_decision text,
  p_message text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_next_stage text;
  v_author_email text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_decision not in ('Accept', 'Minor revision', 'Major revision', 'Reject') then
    raise exception 'Invalid decision.';
  end if;
  if length(trim(coalesce(p_message, ''))) < 10 then
    raise exception 'Please provide a clear decision message for the author.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;

  if v_sub.programme_code = 'AICIC' then
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Scientific & Technical Committee access is required to record AICIC formal decisions.';
    end if;
    if v_sub.stage <> 'Decision recorded' or v_sub.chair_recommendation is null then
      raise exception 'A Track Chair recommendation is required before recording the committee decision.';
    end if;
  else
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'AJIC Editor access required.';
    end if;
    if v_sub.stage <> 'Recommendation' then
      raise exception 'Submission is not ready for an editorial decision.';
    end if;
  end if;

  v_next_stage := case
    when p_decision = 'Accept' then 'Accepted'
    when p_decision = 'Reject' then 'Rejected'
    else 'Revision requested'
  end;

  insert into public.decisions (submission_id, round, decision, message_to_author, recorded_by)
  values (p_submission_id, v_sub.current_round, p_decision, trim(p_message), v_uid);

  update public.submissions
  set final_decision = p_decision,
      decision_message = trim(p_message),
      stage = v_next_stage,
      updated_at = now()
  where id = p_submission_id;

  -- Automatically initialize a production record when accepted
  if v_next_stage = 'Accepted' then
    insert into public.production_records (submission_id, programme_code, production_stage)
    values (p_submission_id, v_sub.programme_code, 'Awaiting production')
    on conflict (submission_id) do nothing;
  end if;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'decision.recorded', jsonb_build_object('decision', p_decision, 'round', v_sub.current_round, 'stage', v_next_stage));

  select email into v_author_email from public.submission_authors
  where submission_id = p_submission_id and is_corresponding = true limit 1;
  if v_author_email is not null and v_author_email <> '' then
    insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
    values (v_sub.programme_code, p_submission_id, v_author_email, 'decision_published');
  end if;

  return v_next_stage;
end;
$$;

-- 2. Production & Publication Records table
create table if not exists public.production_records (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  programme_code text not null references public.programmes(code),
  production_stage text not null default 'Awaiting production' check (production_stage in (
    'Awaiting production', 'Metadata verified', 'Author proof sent', 'Proof approved', 'Ready to publish', 'Published'
  )),
  final_files_verified boolean not null default false,
  metadata_verified boolean not null default false,
  duplicate_gate_passed boolean not null default false,
  volume text,
  issue text,
  article_identifier text,
  doi text,
  published_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.production_records enable row level security;
revoke all on public.production_records from anon, authenticated;
grant select on public.production_records to authenticated;

drop policy if exists production_records_read_authorized on public.production_records;
create policy production_records_read_authorized on public.production_records
for select to authenticated using (public.can_access_submission(submission_id));

-- 3. Editorial Appeals, Corrections & Retractions table
create table if not exists public.editorial_appeals (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid references public.submissions(id) on delete set null,
  programme_code text not null references public.programmes(code),
  record_type text not null check (record_type in ('Appeal', 'Correction', 'Retraction')),
  summary text not null,
  resolution text,
  status text not null default 'Open' check (status in ('Open', 'Under review', 'Resolved', 'Closed')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.editorial_appeals enable row level security;
revoke all on public.editorial_appeals from anon, authenticated;
grant select on public.editorial_appeals to authenticated;

drop policy if exists editorial_appeals_read_staff on public.editorial_appeals;
create policy editorial_appeals_read_staff on public.editorial_appeals
for select to authenticated using (
  public.has_programme_role(programme_code, array['editor', 'committee', 'production', 'admin'])
);

-- 4. Production Update RPC with Mandatory Final Duplicate-Publication Gate
create or replace function public.upsert_production_record(
  p_submission_id uuid,
  p_production_stage text,
  p_final_files_verified boolean,
  p_metadata_verified boolean,
  p_duplicate_gate_passed boolean,
  p_volume text default null,
  p_issue text default null,
  p_article_identifier text default null,
  p_doi text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_unresolved integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if not public.has_programme_role(v_sub.programme_code, array['production', 'editor', 'committee', 'admin']) then
    raise exception 'Production or Editorial access required.';
  end if;

  if p_production_stage = 'Published' then
    if not p_final_files_verified or not p_metadata_verified or not p_duplicate_gate_passed then
      raise exception 'Final files, metadata verification, and the final duplicate-publication check must all pass before publishing.';
    end if;
    select count(*) into v_unresolved from public.similarity_flags
    where submission_id = p_submission_id and status in ('Pending review', 'Rejected as duplicate');
    if v_unresolved > 0 then
      raise exception 'Cannot publish while % unresolved or duplicate-rejected similarity flag(s) remain.', v_unresolved;
    end if;
  end if;

  insert into public.production_records (
    submission_id, programme_code, production_stage,
    final_files_verified, metadata_verified, duplicate_gate_passed,
    volume, issue, article_identifier, doi,
    published_at, updated_by, updated_at
  ) values (
    p_submission_id, v_sub.programme_code, p_production_stage,
    p_final_files_verified, p_metadata_verified, p_duplicate_gate_passed,
    nullif(trim(coalesce(p_volume, '')), ''),
    nullif(trim(coalesce(p_issue, '')), ''),
    nullif(trim(coalesce(p_article_identifier, '')), ''),
    nullif(trim(coalesce(p_doi, '')), ''),
    case when p_production_stage = 'Published' then now() else null end,
    v_uid, now()
  )
  on conflict (submission_id) do update set
    production_stage = excluded.production_stage,
    final_files_verified = excluded.final_files_verified,
    metadata_verified = excluded.metadata_verified,
    duplicate_gate_passed = excluded.duplicate_gate_passed,
    volume = excluded.volume,
    issue = excluded.issue,
    article_identifier = excluded.article_identifier,
    doi = excluded.doi,
    published_at = coalesce(public.production_records.published_at, excluded.published_at),
    updated_by = v_uid,
    updated_at = now();

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'production.updated',
    jsonb_build_object('stage', p_production_stage, 'doi', p_doi, 'duplicate_gate', p_duplicate_gate_passed));
end;
$$;

-- 5. Appeals, Corrections & Retractions RPCs
create or replace function public.create_editorial_appeal(
  p_programme text,
  p_submission_id uuid,
  p_record_type text,
  p_summary text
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
  if not public.has_programme_role(p_programme, array['editor', 'committee', 'production', 'admin']) then
    raise exception 'Editorial or administrative access required.';
  end if;
  if length(trim(coalesce(p_summary, ''))) < 10 then
    raise exception 'Please provide a clear summary (at least 10 characters).';
  end if;

  insert into public.editorial_appeals (submission_id, programme_code, record_type, summary, created_by)
  values (p_submission_id, p_programme, p_record_type, trim(p_summary), v_uid)
  returning id into v_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, p_programme, p_submission_id, 'editorial.appeal_logged', jsonb_build_object('type', p_record_type));

  return v_id;
end;
$$;

create or replace function public.resolve_editorial_appeal(
  p_appeal_id uuid,
  p_status text,
  p_resolution text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_row from public.editorial_appeals where id = p_appeal_id;
  if not found then raise exception 'Record not found.'; end if;
  if not public.has_programme_role(v_row.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial access required.';
  end if;

  update public.editorial_appeals
  set status = p_status,
      resolution = nullif(trim(coalesce(p_resolution, '')), ''),
      updated_at = now()
  where id = p_appeal_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_row.programme_code, v_row.submission_id, 'editorial.appeal_updated', jsonb_build_object('status', p_status));
end;
$$;

-- 6. Scopus Readiness & Editorial Evidence Metrics RPC
create or replace function public.get_scopus_readiness_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_total_ajic integer;
  v_total_aicic integer;
  v_reviews_total integer;
  v_assignments_responded integer;
  v_assignments_total integer;
  v_published_ajic integer;
  v_published_aicic integer;
  v_appeals_count integer;
  v_flags_total integer;
  v_flags_resolved integer;
  v_profiles_total integer;
  v_profiles_with_orcid integer;
  v_profiles_with_affiliation integer;
  v_countries jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not (
    public.has_programme_role('AJIC', array['editor', 'production', 'admin'])
    or public.has_programme_role('AICIC', array['committee', 'production', 'admin'])
  ) then
    raise exception 'Editorial or Administrative access required.';
  end if;

  select count(*) into v_total_ajic from public.submissions where programme_code = 'AJIC';
  select count(*) into v_total_aicic from public.submissions where programme_code = 'AICIC';
  select count(*) into v_reviews_total from public.reviews;
  select count(*) into v_assignments_total from public.reviewer_assignments;
  select count(*) into v_assignments_responded from public.reviewer_assignments where response <> 'Invited';
  select count(*) into v_published_ajic from public.production_records where programme_code = 'AJIC' and production_stage = 'Published';
  select count(*) into v_published_aicic from public.production_records where programme_code = 'AICIC' and production_stage = 'Published';
  select count(*) into v_appeals_count from public.editorial_appeals;
  select count(*) into v_flags_total from public.similarity_flags;
  select count(*) into v_flags_resolved from public.similarity_flags where status <> 'Pending review';
  select count(*) into v_profiles_total from public.profiles;
  select count(*) into v_profiles_with_orcid from public.profiles where length(trim(coalesce(orcid, ''))) >= 15;
  select count(*) into v_profiles_with_affiliation from public.profiles where length(trim(coalesce(affiliation, ''))) >= 2;

  select coalesce(jsonb_agg(jsonb_build_object('country', country, 'count', cnt) order by cnt desc), '[]'::jsonb)
  into v_countries
  from (
    select coalesce(nullif(trim(country), ''), 'Unspecified') as country, count(*) as cnt
    from public.profiles
    group by 1
    order by cnt desc
    limit 12
  ) c;

  return jsonb_build_object(
    'total_ajic', v_total_ajic,
    'total_aicic', v_total_aicic,
    'reviews_submitted', v_reviews_total,
    'assignments_total', v_assignments_total,
    'coi_response_rate', case when v_assignments_total > 0 then round((v_assignments_responded::numeric / v_assignments_total) * 100) else 100 end,
    'published_ajic', v_published_ajic,
    'published_aicic', v_published_aicic,
    'appeals_and_corrections', v_appeals_count,
    'originality_flags_total', v_flags_total,
    'originality_flags_resolved', v_flags_resolved,
    'profiles_total', v_profiles_total,
    'orcid_completeness_pct', case when v_profiles_total > 0 then round((v_profiles_with_orcid::numeric / v_profiles_total) * 100) else 0 end,
    'affiliation_completeness_pct', case when v_profiles_total > 0 then round((v_profiles_with_affiliation::numeric / v_profiles_total) * 100) else 0 end,
    'author_countries', v_countries
  );
end;
$$;

revoke all on function
  public.upsert_production_record(uuid, text, boolean, boolean, boolean, text, text, text, text),
  public.create_editorial_appeal(text, uuid, text, text),
  public.resolve_editorial_appeal(uuid, text, text),
  public.get_scopus_readiness_metrics()
from public, anon;

grant execute on function
  public.upsert_production_record(uuid, text, boolean, boolean, boolean, text, text, text, text),
  public.create_editorial_appeal(text, uuid, text, text),
  public.resolve_editorial_appeal(uuid, text, text),
  public.get_scopus_readiness_metrics()
to authenticated;
