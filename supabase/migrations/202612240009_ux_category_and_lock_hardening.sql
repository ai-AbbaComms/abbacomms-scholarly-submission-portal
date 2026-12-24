-- Migration: 202612240009_ux_category_and_lock_hardening.sql
-- Description: Enforce exact AICIC category matching & normalised canonical storage, reject null/NaN word counts,
-- re-check actor's admin role under advisory lock in suspend/revoke, and isolate test profiles and test appeals in Scopus metrics.
--
-- EXECUTION ORDER REQUIREMENT:
-- Prerequisite: 202612240007 (adds opens_at) must be run prior to create_submission calls referencing opens_at.
-- If 202612240007 and 202612240008 have not been run in production yet, run 007 first, then 008, then 009
-- (or run the consolidated deployment script provided in the release report).

-- 1. Update create_submission with exact category whitelist, canonical label storage, and strict word count checks
create or replace function public.create_submission(
  p_programme text,
  p_track_id uuid,
  p_category text,
  p_title text,
  p_abstract text,
  p_keywords text,
  p_word_count integer,
  p_originality_declared boolean,
  p_coauthors jsonb default '[]'::jsonb,
  p_source_submission_id uuid default null,
  p_funding_statement text default null,
  p_coi_declaration text default null,
  p_ai_use_disclosure text default null,
  p_related_publications_disclosed boolean default false,
  p_related_publications_note text default null,
  p_extension_explanation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_profile record;
  v_ref text;
  v_submission_id uuid;
  v_coauthor jsonb;
  v_order integer := 1;
  v_opens_at timestamptz;
  v_deadline_at timestamptz;
  v_abstract_words integer;
  v_norm_cat text;
  v_canonical_cat text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['author']) then
    raise exception 'Author access is required for %.', p_programme;
  end if;

  -- 1. Intake gating: fail closed if programme_settings missing, intake not yet open, or deadline expired
  select opens_at, deadline_at into v_opens_at, v_deadline_at
  from public.programme_settings
  where programme_code = p_programme;

  if not found then
    raise exception 'Intake settings for % not found; intake is closed.', p_programme;
  end if;

  if v_opens_at is not null and clock_timestamp() < v_opens_at then
    raise exception 'Manuscript intake for % is not yet open (opens %).', p_programme, v_opens_at;
  end if;

  if v_deadline_at is not null and clock_timestamp() > v_deadline_at then
    raise exception 'Manuscript intake for % has closed (deadline was %).', p_programme, v_deadline_at;
  end if;

  -- 2. Word count, category validation, and abstract content validation (fail closed; do not trust client count)
  if length(trim(coalesce(p_title, ''))) < 5 then
    raise exception 'Please provide a valid manuscript title.';
  end if;

  v_abstract_words := array_length(regexp_split_to_array(trim(coalesce(p_abstract, '')), '\s+'), 1);
  if v_abstract_words is null or v_abstract_words < 20 then
    raise exception 'Please provide a complete abstract (minimum 20 words).';
  end if;

  -- Strict numeric validation: reject null, non-positive, or missing word counts immediately
  if p_word_count is null or p_word_count <= 0 then
    raise exception 'Please provide a valid declared word count.';
  end if;

  if p_programme = 'AICIC' then
    v_norm_cat := regexp_replace(lower(trim(coalesce(p_category, ''))), '\s+', ' ', 'g');
    if v_norm_cat = 'extended abstract' then
      v_canonical_cat := 'Extended abstract';
      if p_word_count > 1500 or v_abstract_words > 1500 then
        raise exception 'Extended abstract word count exceeds the official maximum limit of 1,500 words.';
      end if;
      if p_word_count < 800 then
        raise exception 'Extended abstract declared word count (%) is below the official minimum of 800 words.', p_word_count;
      end if;
    elsif v_norm_cat = 'short paper' then
      v_canonical_cat := 'Short paper';
      if p_word_count > 4000 then
        raise exception 'Short paper word count (%) exceeds the official maximum limit of 4,000 words.', p_word_count;
      end if;
      if p_word_count < 2000 then
        raise exception 'Short paper declared word count (%) is below the official minimum of 2,000 words.', p_word_count;
      end if;
    elsif v_norm_cat = 'full paper' then
      v_canonical_cat := 'Full paper';
      if p_word_count > 8000 then
        raise exception 'Full paper word count (%) exceeds the official maximum limit of 8,000 words.', p_word_count;
      end if;
      if p_word_count < 4000 then
        raise exception 'Full paper declared word count (%) is below the official minimum of 4,000 words.', p_word_count;
      end if;
    else
      raise exception 'Unrecognised manuscript category for AICIC: "%". Official categories are: Full paper, Short paper, Extended abstract.', p_category;
    end if;
  else
    v_canonical_cat := trim(coalesce(p_category, 'Manuscript'));
    if p_word_count < 100 then
      raise exception 'Please provide a valid estimated word count (minimum 100 words).';
    end if;
  end if;

  if not p_originality_declared then
    raise exception 'Originality declaration must be confirmed before submission.';
  end if;

  if not exists (
    select 1 from public.tracks where id = p_track_id and programme_code = p_programme and active = true
  ) then
    raise exception 'Selected track is not active for %.', p_programme;
  end if;

  select email into v_email from auth.users where id = v_uid;
  select display_name, affiliation into v_profile from public.profiles where user_id = v_uid;

  v_ref := public.next_submission_reference(p_programme);

  insert into public.submissions (
    reference, programme_code, track_id, category, title, abstract, keywords,
    word_count, originality_declared, edition, stage, current_round, source_submission_id,
    funding_statement, coi_declaration, ai_use_disclosure,
    related_publications_disclosed, related_publications_note, extension_explanation
  ) values (
    v_ref, p_programme, p_track_id, v_canonical_cat, trim(p_title), trim(p_abstract), trim(coalesce(p_keywords, '')),
    p_word_count, true, case when p_programme = 'AICIC' then 'AICIC 2027' else 'AJIC' end,
    'Screening', 1, p_source_submission_id,
    nullif(trim(coalesce(p_funding_statement, '')), ''),
    nullif(trim(coalesce(p_coi_declaration, '')), ''),
    nullif(trim(coalesce(p_ai_use_disclosure, '')), ''),
    coalesce(p_related_publications_disclosed, false),
    nullif(trim(coalesce(p_related_publications_note, '')), ''),
    nullif(trim(coalesce(p_extension_explanation, '')), '')
  ) returning id into v_submission_id;

  insert into public.submission_authors (
    submission_id, user_id, display_name, email, affiliation, author_order, is_corresponding
  ) values (
    v_submission_id, v_uid,
    coalesce(nullif(trim(v_profile.display_name), ''), split_part(coalesce(v_email, ''), '@', 1), 'Author'),
    coalesce(v_email, ''),
    v_profile.affiliation,
    1, true
  );

  if p_coauthors is not null and jsonb_typeof(p_coauthors) = 'array' then
    for v_coauthor in select * from jsonb_array_elements(p_coauthors) loop
      if length(trim(coalesce(v_coauthor ->> 'display_name', ''))) > 0 then
        v_order := v_order + 1;
        insert into public.submission_authors (
          submission_id, user_id, display_name, email, affiliation, author_order, is_corresponding
        ) values (
          v_submission_id, null,
          trim(v_coauthor ->> 'display_name'),
          nullif(trim(coalesce(v_coauthor ->> 'email', '')), ''),
          nullif(trim(coalesce(v_coauthor ->> 'affiliation', '')), ''),
          v_order, false
        );
      end if;
    end loop;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, p_programme, 'submission.created',
    jsonb_build_object('submission_id', v_submission_id, 'reference', v_ref, 'category', v_canonical_cat, 'word_count', p_word_count)
  );

  return jsonb_build_object('id', v_submission_id, 'reference', v_ref);
end;
$$;

revoke all on function public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid, text, text, text, boolean, text, text) from public, anon;
grant execute on function public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid, text, text, text, boolean, text, text) to authenticated;

-- 2. Update suspend_programme_role: serialize under advisory lock and re-check actor role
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

  -- Re-verify caller's administrator role under advisory lock to prevent stale-role concurrency bypass
  if not public.has_programme_role(v_role.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_role.programme_code;
  end if;

  -- Re-read target role after acquiring advisory lock to guarantee fresh state under concurrency
  select * into v_role from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;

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

-- 3. Update revoke_programme_role: serialize under advisory lock and re-check actor role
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

  -- Re-verify caller's administrator role under advisory lock to prevent stale-role concurrency bypass
  if not public.has_programme_role(v_row.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_row.programme_code;
  end if;

  -- Re-read target role after acquiring advisory lock to guarantee fresh state under concurrency
  select * into v_row from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;

  -- Enforce self-revocation guard
  if v_row.user_id = v_uid and v_row.role = 'admin' then
    raise exception 'Administrators cannot revoke their own admin role.';
  end if;

  -- Enforce last-active-admin lockout guard (only when target is currently active)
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

-- 4. Update get_scopus_readiness_metrics: filter test profiles and test appeals
create or replace function public.get_scopus_readiness_metrics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_total_ajic integer;
  v_total_aicic integer;
  v_reviews_total integer;
  v_assignments_total integer;
  v_assignments_responded integer;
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
    public.has_programme_role('AJIC', array['editor', 'admin']) or
    public.has_programme_role('AICIC', array['committee', 'admin'])
  ) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  -- Submissions: filter test/sandbox submissions from official reporting metrics
  select count(*) into v_total_ajic
  from public.submissions
  where programme_code = 'AJIC'
    and reference not ilike 'TEST-%'
    and reference not ilike 'SAMPLE-%'
    and reference <> 'MOCK'
    and title not ilike '[test]%'
    and title not ilike '(test)%';

  select count(*) into v_total_aicic
  from public.submissions
  where programme_code = 'AICIC'
    and reference not ilike 'TEST-%'
    and reference not ilike 'SAMPLE-%'
    and reference <> 'MOCK'
    and title not ilike '[test]%'
    and title not ilike '(test)%';

  -- Reviews: exclude reviews for test/sandbox submissions
  select count(*) into v_reviews_total
  from public.reviews r
  join public.reviewer_assignments ra on ra.id = r.assignment_id
  join public.submissions s on s.id = ra.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Assignments: exclude assignments for test/sandbox submissions
  select count(*) into v_assignments_total
  from public.reviewer_assignments ra
  join public.submissions s on s.id = ra.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Assignments responded: exclude test/sandbox submissions
  select count(*) into v_assignments_responded
  from public.reviewer_assignments ra
  join public.submissions s on s.id = ra.submission_id
  where ra.response <> 'Invited'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Production published: exclude test/sandbox submissions
  select count(*) into v_published_ajic
  from public.production_records pr
  join public.submissions s on s.id = pr.submission_id
  where pr.programme_code = 'AJIC'
    and pr.production_stage = 'Published'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  select count(*) into v_published_aicic
  from public.production_records pr
  join public.submissions s on s.id = pr.submission_id
  where pr.programme_code = 'AICIC'
    and pr.production_stage = 'Published'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Appeals and corrections: exclude test/sandbox submissions AND test appeal summaries
  select count(*) into v_appeals_count
  from public.editorial_appeals ea
  left join public.submissions s on s.id = ea.submission_id
  where ea.summary not ilike '[test]%'
    and ea.summary not ilike '(test)%'
    and ea.summary not ilike 'test%'
    and (s.id is null or (
      s.reference not ilike 'TEST-%'
      and s.reference not ilike 'SAMPLE-%'
      and s.reference <> 'MOCK'
      and s.title not ilike '[test]%'
      and s.title not ilike '(test)%'
    ));

  -- Similarity flags: exclude test/sandbox submissions
  select count(*) into v_flags_total
  from public.similarity_flags sf
  join public.submissions s on s.id = sf.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  select count(*) into v_flags_resolved
  from public.similarity_flags sf
  join public.submissions s on s.id = sf.submission_id
  where sf.status <> 'Pending review'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Profiles: filter test/sandbox profiles from official reporting metrics
  select count(*) into v_profiles_total
  from public.profiles
  where display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test%'
    and display_name not ilike 'sample%'
    and (email is null or (email not ilike '%test%' and email not ilike '%example.com'));

  select count(*) into v_profiles_with_orcid
  from public.profiles
  where length(trim(coalesce(orcid, ''))) >= 15
    and display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test%'
    and display_name not ilike 'sample%'
    and (email is null or (email not ilike '%test%' and email not ilike '%example.com'));

  select count(*) into v_profiles_with_affiliation
  from public.profiles
  where length(trim(coalesce(affiliation, ''))) >= 2
    and display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test%'
    and display_name not ilike 'sample%'
    and (email is null or (email not ilike '%test%' and email not ilike '%example.com'));

  select coalesce(jsonb_agg(jsonb_build_object('country', country, 'count', cnt) order by cnt desc), '[]'::jsonb)
  into v_countries
  from (
    select coalesce(nullif(trim(country), ''), 'Unspecified') as country, count(*) as cnt
    from public.profiles
    where country is not null
      and trim(country) <> ''
      and display_name not ilike '[test]%'
      and display_name not ilike '(test)%'
      and display_name not ilike 'test%'
      and display_name not ilike 'sample%'
      and (email is null or (email not ilike '%test%' and email not ilike '%example.com'))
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

revoke all on function public.get_scopus_readiness_metrics() from public, anon;
grant execute on function public.get_scopus_readiness_metrics() to authenticated;
