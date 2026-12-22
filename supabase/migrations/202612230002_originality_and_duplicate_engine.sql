-- WP 2: Publication Originality, Cross-Programme Duplicate Detection & Author Disclosures
-- Apply after 202612230001_aicic_ajic_official_alignment.sql

create extension if not exists pg_trgm with schema extensions;

-- 1. Disclosure & related-publication linkage columns on submissions
alter table public.submissions
  add column if not exists related_publications_disclosed boolean not null default false,
  add column if not exists related_publications_note text,
  add column if not exists extension_explanation text,
  add column if not exists funding_statement text,
  add column if not exists coi_declaration text,
  add column if not exists ai_use_disclosure text,
  add column if not exists related_submission_id uuid references public.submissions(id) on delete set null;

-- 2. Similarity & Overlap Flags table
create table if not exists public.similarity_flags (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  matched_submission_id uuid references public.submissions(id) on delete set null,
  match_type text not null check (match_type in (
    'title_overlap',
    'abstract_overlap',
    'concurrent_cross_programme',
    'exact_file_hash',
    'same_author_overlap'
  )),
  similarity_score numeric(5,2) not null check (similarity_score >= 0 and similarity_score <= 100),
  details text,
  status text not null default 'Pending review' check (status in (
    'Pending review',
    'Cleared',
    'Extension verified',
    'Rejected as duplicate'
  )),
  editorial_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (submission_id, matched_submission_id, match_type)
);

create index if not exists similarity_flags_submission_idx on public.similarity_flags (submission_id, status);
create index if not exists submissions_title_trgm_idx on public.submissions using gin (lower(title) extensions.gin_trgm_ops);
create index if not exists submissions_abstract_trgm_idx on public.submissions using gin (lower(abstract) extensions.gin_trgm_ops);

alter table public.similarity_flags enable row level security;
revoke all on public.similarity_flags from anon, authenticated;
grant select on public.similarity_flags to authenticated;

drop policy if exists similarity_flags_read_staff on public.similarity_flags;
create policy similarity_flags_read_staff on public.similarity_flags
for select to authenticated using (
  exists (
    select 1 from public.submissions s
    where s.id = submission_id
      and public.has_programme_role(s.programme_code, array['chair', 'editor', 'admin'], s.track_id)
  )
);

-- 3. Automated Originality & Duplicate-Detection RPC
create or replace function public.run_originality_check(p_submission_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_match record;
  v_count integer := 0;
begin
  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;

  -- A. Title similarity & concurrent cross-programme overlap
  for v_match in
    select
      other.id as matched_id,
      other.reference as matched_ref,
      other.programme_code as matched_prog,
      other.stage as matched_stage,
      round((extensions.similarity(lower(v_sub.title), lower(other.title)) * 100)::numeric, 2) as score
    from public.submissions other
    where other.id <> v_sub.id
      and extensions.similarity(lower(v_sub.title), lower(other.title)) >= 0.45
  loop
    insert into public.similarity_flags (submission_id, matched_submission_id, match_type, similarity_score, details)
    values (
      v_sub.id,
      v_match.matched_id,
      case
        when v_match.matched_prog <> v_sub.programme_code
          and v_match.matched_stage not in ('Rejected')
        then 'concurrent_cross_programme'
        else 'title_overlap'
      end,
      v_match.score,
      format('Matched %s (%s · %s) with %s%% title similarity.', v_match.matched_ref, v_match.matched_prog, v_match.matched_stage, v_match.score)
    )
    on conflict (submission_id, matched_submission_id, match_type) do update
      set similarity_score = excluded.similarity_score,
          details = excluded.details;
    v_count := v_count + 1;
  end loop;

  -- B. Abstract similarity
  for v_match in
    select
      other.id as matched_id,
      other.reference as matched_ref,
      other.programme_code as matched_prog,
      round((extensions.similarity(lower(v_sub.abstract), lower(other.abstract)) * 100)::numeric, 2) as score
    from public.submissions other
    where other.id <> v_sub.id
      and extensions.similarity(lower(v_sub.abstract), lower(other.abstract)) >= 0.40
  loop
    insert into public.similarity_flags (submission_id, matched_submission_id, match_type, similarity_score, details)
    values (
      v_sub.id,
      v_match.matched_id,
      'abstract_overlap',
      v_match.score,
      format('Abstract overlaps %s%% with %s (%s).', v_match.score, v_match.matched_ref, v_match.matched_prog)
    )
    on conflict (submission_id, matched_submission_id, match_type) do update
      set similarity_score = excluded.similarity_score,
          details = excluded.details;
    v_count := v_count + 1;
  end loop;

  -- C. Exact SHA-256 manuscript file hash match across any submission
  for v_match in
    select distinct
      other_f.submission_id as matched_id,
      other_s.reference as matched_ref,
      other_s.programme_code as matched_prog,
      my_f.original_name as file_name
    from public.submission_files my_f
    join public.submission_files other_f
      on other_f.sha256_hash = my_f.sha256_hash
      and other_f.submission_id <> my_f.submission_id
    join public.submissions other_s on other_s.id = other_f.submission_id
    where my_f.submission_id = v_sub.id
      and my_f.sha256_hash is not null
  loop
    insert into public.similarity_flags (submission_id, matched_submission_id, match_type, similarity_score, details)
    values (
      v_sub.id,
      v_match.matched_id,
      'exact_file_hash',
      100.00,
      format('Identical file fingerprint (SHA-256) detected with %s (%s) on "%s".', v_match.matched_ref, v_match.matched_prog, v_match.file_name)
    )
    on conflict (submission_id, matched_submission_id, match_type) do nothing;
    v_count := v_count + 1;
  end loop;

  -- D. Same author submitting related title across programmes
  for v_match in
    select distinct
      other_s.id as matched_id,
      other_s.reference as matched_ref,
      other_s.programme_code as matched_prog,
      round((extensions.similarity(lower(v_sub.title), lower(other_s.title)) * 100)::numeric, 2) as score
    from public.submission_authors my_a
    join public.submission_authors other_a
      on lower(my_a.email) = lower(other_a.email)
      and other_a.submission_id <> my_a.submission_id
    join public.submissions other_s on other_s.id = other_a.submission_id
    where my_a.submission_id = v_sub.id
      and other_s.programme_code <> v_sub.programme_code
      and extensions.similarity(lower(v_sub.title), lower(other_s.title)) >= 0.25
  loop
    insert into public.similarity_flags (submission_id, matched_submission_id, match_type, similarity_score, details)
    values (
      v_sub.id,
      v_match.matched_id,
      'same_author_overlap',
      v_match.score,
      format('Same author submitted related work %s (%s) with %s%% title overlap.', v_match.matched_ref, v_match.matched_prog, v_match.score)
    )
    on conflict (submission_id, matched_submission_id, match_type) do nothing;
    v_count := v_count + 1;
  end loop;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, v_sub.id, 'originality.checked', jsonb_build_object('flags_found', v_count));

  return jsonb_build_object('flags_found', v_count);
end;
$$;

-- 4. Editorial Disposition RPC for Flagged Similarity Cases
create or replace function public.resolve_similarity_flag(
  p_flag_id uuid,
  p_status text,
  p_editorial_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_flag record;
  v_sub record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_status not in ('Pending review', 'Cleared', 'Extension verified', 'Rejected as duplicate') then
    raise exception 'Invalid disposition status.';
  end if;
  if length(trim(coalesce(p_editorial_note, ''))) < 5 then
    raise exception 'Please provide an editorial explanation for this decision.';
  end if;

  select * into v_flag from public.similarity_flags where id = p_flag_id;
  if not found then raise exception 'Similarity flag not found.'; end if;

  select * into v_sub from public.submissions where id = v_flag.submission_id;
  if not public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'admin'], v_sub.track_id) then
    raise exception 'Authorised editorial or chair role required.';
  end if;

  update public.similarity_flags
  set status = p_status,
      editorial_note = trim(p_editorial_note),
      reviewed_by = v_uid,
      reviewed_at = now()
  where id = p_flag_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, v_sub.id, 'originality.flag_resolved',
    jsonb_build_object('flag_id', p_flag_id, 'status', p_status, 'note', trim(p_editorial_note)));
end;
$$;

-- 5. Update create_submission to store full ethics/overlap disclosures and auto-run originality check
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
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['author']) then
    raise exception 'Author access is required for %.', p_programme;
  end if;
  if not p_originality_declared then
    raise exception 'Originality declaration must be confirmed before submission.';
  end if;
  if length(trim(coalesce(p_title, ''))) < 5 then raise exception 'Please provide a valid manuscript title.'; end if;
  if length(trim(coalesce(p_abstract, ''))) < 20 then raise exception 'Please provide a complete abstract.'; end if;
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
    v_ref, p_programme, p_track_id, trim(p_category), trim(p_title), trim(p_abstract), trim(coalesce(p_keywords, '')),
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
          left(trim(v_coauthor ->> 'display_name'), 120),
          left(trim(coalesce(v_coauthor ->> 'email', '')), 200),
          nullif(left(trim(coalesce(v_coauthor ->> 'affiliation', '')), 200), ''),
          v_order, false
        );
      end if;
    end loop;
  end if;

  if p_source_submission_id is not null and p_programme = 'AJIC' then
    update public.submissions
    set ajic_invitation_status = 'Accepted', updated_at = now()
    where id = p_source_submission_id and programme_code = 'AICIC';
  end if;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, p_programme, v_submission_id, 'submission.created', jsonb_build_object('reference', v_ref, 'category', trim(p_category)));

  -- Automatically run cross-programme duplicate & originality screening
  perform public.run_originality_check(v_submission_id);

  if v_email is not null and v_email <> '' then
    insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
    values (p_programme, v_submission_id, v_email, 'submission_received');
  end if;

  return jsonb_build_object('id', v_submission_id, 'reference', v_ref);
end;
$$;

revoke all on function
  public.run_originality_check(uuid),
  public.resolve_similarity_flag(uuid, text, text),
  public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid, text, text, text, boolean, text, text)
from public, anon;

grant execute on function
  public.run_originality_check(uuid),
  public.resolve_similarity_flag(uuid, text, text),
  public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid, text, text, text, boolean, text, text)
to authenticated;
