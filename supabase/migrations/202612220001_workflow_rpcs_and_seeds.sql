-- Phase 1: Workflow RPCs, schema enhancements, atomic references, and starter seeds.
-- Apply after 202612190001_initial_portal_schema.sql and 202612190002_auth_profile_and_member_roles.sql.

-- 1. Schema enhancements for full scholarly workflow
alter table public.submissions
  add column if not exists edition text not null default 'AICIC 2027',
  add column if not exists word_count integer check (word_count is null or word_count > 0),
  add column if not exists originality_declared boolean not null default false,
  add column if not exists ajic_invitation_status text check (ajic_invitation_status is null or ajic_invitation_status in ('Invited', 'Accepted', 'Declined')),
  add column if not exists ajic_invitation_note text,
  add column if not exists source_submission_id uuid references public.submissions(id) on delete set null;

create table if not exists public.submission_sequences (
  programme_code text primary key references public.programmes(code),
  prefix text not null,
  last_number integer not null default 0
);

insert into public.submission_sequences (programme_code, prefix, last_number) values
  ('AICIC', 'AICIC27-', 0),
  ('AJIC', 'AJIC-', 0)
on conflict (programme_code) do nothing;

create table if not exists public.author_responses (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  round integer not null default 1 check (round > 0),
  kind text not null check (kind in ('Correction', 'Revision', 'Final files', 'Decision response')),
  message text not null,
  file_id uuid references public.submission_files(id) on delete set null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.review_drafts (
  assignment_id uuid primary key references public.reviewer_assignments(id) on delete cascade,
  scores jsonb not null default '{}'::jsonb,
  author_comments text not null default '',
  chair_comments text not null default '',
  recommendation text check (recommendation is null or recommendation in ('Accept', 'Minor revision', 'Major revision', 'Reject')),
  updated_at timestamptz not null default now()
);

create index if not exists author_responses_submission_idx on public.author_responses (submission_id, created_at desc);

alter table public.submission_sequences enable row level security;
alter table public.author_responses enable row level security;
alter table public.review_drafts enable row level security;

revoke all on public.submission_sequences, public.author_responses, public.review_drafts from anon, authenticated;
grant select on public.author_responses, public.review_drafts to authenticated;

drop policy if exists author_responses_read_authorized on public.author_responses;
create policy author_responses_read_authorized on public.author_responses for select to authenticated using (
  public.can_access_submission(submission_id)
);

drop policy if exists review_drafts_read_own on public.review_drafts;
create policy review_drafts_read_own on public.review_drafts for select to authenticated using (
  exists (
    select 1 from public.reviewer_assignments ra
    where ra.id = assignment_id and ra.reviewer_id = (select auth.uid())
  )
);

-- Allow staff (chair, editor, admin) to read profiles of members in their programme (e.g. reviewers)
drop policy if exists profiles_read_self_or_staff on public.profiles;
create policy profiles_read_self_or_staff on public.profiles for select to authenticated using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.programme_roles staff
    where staff.user_id = (select auth.uid())
      and staff.role in ('chair', 'editor', 'admin')
  )
);

-- 2. Starter seeds for tracks and programme settings (idempotent, editable by Admin)
insert into public.tracks (programme_code, name, active) values
  ('AICIC', 'Digital Inclusion & Connectivity', true),
  ('AICIC', 'Innovation for Sustainable Development', true),
  ('AICIC', 'AI, Data & Emerging Technologies', true),
  ('AICIC', 'Strategic & Corporate Communication', true),
  ('AJIC', 'Strategic Communication', true),
  ('AJIC', 'AI and Society', true),
  ('AJIC', 'Media, Journalism & Public Policy', true),
  ('AJIC', 'Innovation & Communication Systems', true)
on conflict (programme_code, name) do nothing;

insert into public.programme_settings (programme_code, timezone, deadline_at, categories, review_policy, notification_templates) values
  (
    'AICIC',
    'Africa/Lagos',
    '2027-06-18T17:00:00+01:00'::timestamptz,
    '["Full paper", "Short paper", "Extended abstract"]'::jsonb,
    '{"target": 2, "thirdReview": "chair-requested", "anonymity": "Double anonymous", "criteria": ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]}'::jsonb,
    '{"submission_received": "Thank you for submitting your paper to AICIC 2027. Your manuscript is queued for initial completeness and scope screening.", "decision_published": "A committee decision has been recorded for your AICIC 2027 submission. Please sign in to your workspace to view the full feedback.", "reviewer_invited": "You have been invited to review a manuscript for AICIC 2027. Sign in to inspect the abstract and declare any conflict of interest."}'::jsonb
  ),
  (
    'AJIC',
    'Africa/Lagos',
    null,
    '["Research article", "Review paper", "Case study", "Policy brief"]'::jsonb,
    '{"target": 2, "thirdReview": "editor-requested", "anonymity": "Double anonymous", "criteria": ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]}'::jsonb,
    '{"submission_received": "Thank you for submitting your manuscript to the AbbaComms Journal of Innovation & Communication (AJIC). Your submission is awaiting editorial screening.", "decision_published": "An editorial decision has been recorded for your AJIC manuscript. Please sign in to your workspace to review the feedback and next steps.", "reviewer_invited": "You have been invited to serve as an independent peer reviewer for AJIC. Sign in to view the abstract and respond."}'::jsonb
  )
on conflict (programme_code) do nothing;

-- 3. Public read helper (safe metadata only, never exposes internal templates)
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

  select timezone, deadline_at, categories, review_policy into v_settings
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
    'tracks', v_tracks
  );
end;
$$;

revoke all on function public.get_public_programme_info(text) from public;
grant execute on function public.get_public_programme_info(text) to anon, authenticated;

-- 4. Atomic reference generator (internal helper)
create or replace function public.next_submission_reference(p_programme text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_num integer;
begin
  update public.submission_sequences
  set last_number = last_number + 1
  where programme_code = p_programme
  returning prefix, last_number into v_prefix, v_num;

  if not found then
    raise exception 'Unknown programme sequence: %', p_programme;
  end if;

  return v_prefix || lpad(v_num::text, 4, '0');
end;
$$;

revoke all on function public.next_submission_reference(text) from public, anon, authenticated;

-- 5. Author: Create submission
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
  p_source_submission_id uuid default null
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
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if not public.has_programme_role(p_programme, array['author']) then
    raise exception 'Author access is required for %.', p_programme;
  end if;
  if not p_originality_declared then
    raise exception 'Originality declaration must be confirmed before submission.';
  end if;
  if length(trim(coalesce(p_title, ''))) < 5 then
    raise exception 'Please provide a valid manuscript title.';
  end if;
  if length(trim(coalesce(p_abstract, ''))) < 20 then
    raise exception 'Please provide a complete abstract.';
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
    word_count, originality_declared, edition, stage, current_round, source_submission_id
  ) values (
    v_ref, p_programme, p_track_id, trim(p_category), trim(p_title), trim(p_abstract), trim(coalesce(p_keywords, '')),
    p_word_count, true, case when p_programme = 'AICIC' then 'AICIC 2027' else 'AJIC' end,
    'Screening', 1, p_source_submission_id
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

  if v_email is not null and v_email <> '' then
    insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
    values (p_programme, v_submission_id, v_email, 'submission_received');
  end if;

  return jsonb_build_object('id', v_submission_id, 'reference', v_ref);
end;
$$;

-- 6. Author/Staff: Register uploaded file metadata
create or replace function public.register_submission_file(
  p_submission_id uuid,
  p_file_kind text,
  p_object_path text,
  p_original_name text,
  p_media_type text,
  p_size_bytes bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_file_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select id, programme_code, track_id, current_round into v_sub
  from public.submissions where id = p_submission_id;
  if not found then
    raise exception 'Submission not found.';
  end if;

  if not (
    exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = v_uid)
    or public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'admin'], v_sub.track_id)
  ) then
    raise exception 'Not authorized to upload files for this submission.';
  end if;

  if p_file_kind not in ('manuscript', 'revision', 'final', 'supplementary') then
    raise exception 'Invalid file kind.';
  end if;
  if p_size_bytes <= 0 or p_size_bytes > 26214400 then
    raise exception 'File size must be between 1 byte and 25 MB.';
  end if;

  insert into public.submission_files (
    submission_id, uploaded_by, file_kind, round, object_path, original_name, media_type, size_bytes
  ) values (
    p_submission_id, v_uid, p_file_kind, v_sub.current_round, p_object_path, left(trim(p_original_name), 255), p_media_type, p_size_bytes
  ) returning id into v_file_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'file.uploaded', jsonb_build_object('file_id', v_file_id, 'kind', p_file_kind, 'name', p_original_name));

  return v_file_id;
end;
$$;

-- 7. Reviewer: COI Preview (strictly title, abstract, keywords, programme, round — NO author PII)
create or replace function public.get_reviewer_coi_preview(p_assignment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select ra.id, ra.response, ra.round, ra.due_at, ra.invitation_note,
         s.reference, s.programme_code, s.category, s.title, s.abstract, s.keywords,
         t.name as track_name
  into v_row
  from public.reviewer_assignments ra
  join public.submissions s on s.id = ra.submission_id
  join public.tracks t on t.id = s.track_id
  where ra.id = p_assignment_id and ra.reviewer_id = v_uid;

  if not found then
    raise exception 'Assignment not found.';
  end if;

  return jsonb_build_object(
    'assignment_id', v_row.id,
    'response', v_row.response,
    'round', v_row.round,
    'due_at', v_row.due_at,
    'invitation_note', v_row.invitation_note,
    'reference', v_row.reference,
    'programme_code', v_row.programme_code,
    'category', v_row.category,
    'track_name', v_row.track_name,
    'title', v_row.title,
    'abstract', v_row.abstract,
    'keywords', v_row.keywords
  );
end;
$$;

-- 8. Helper to re-evaluate whether a submission has met its review target
create or replace function public.refresh_submission_review_stage(p_submission_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub record;
  v_target integer := 2;
  v_completed integer;
  v_outstanding integer;
  v_next_stage text;
begin
  select id, programme_code, stage, current_round into v_sub
  from public.submissions where id = p_submission_id;

  if not found or v_sub.stage <> 'In review' then
    return v_sub.stage;
  end if;

  select coalesce((review_policy ->> 'target')::integer, 2) into v_target
  from public.programme_settings where programme_code = v_sub.programme_code;

  select count(distinct ra.reviewer_id) into v_completed
  from public.reviewer_assignments ra
  join public.reviews r on r.assignment_id = ra.id
  where ra.submission_id = p_submission_id and ra.round = v_sub.current_round;

  select count(*) into v_outstanding
  from public.reviewer_assignments ra
  left join public.reviews r on r.assignment_id = ra.id
  where ra.submission_id = p_submission_id
    and ra.round = v_sub.current_round
    and ra.response in ('Invited', 'Accepted')
    and r.id is null;

  if v_completed >= v_target and v_outstanding = 0 then
    v_next_stage := 'Recommendation';
    update public.submissions set stage = v_next_stage, updated_at = now() where id = p_submission_id;
    return v_next_stage;
  end if;

  return v_sub.stage;
end;
$$;

revoke all on function public.refresh_submission_review_stage(uuid) from public, anon, authenticated;

-- 9. Reviewer: Respond to invitation (Accept / Decline / Conflict)
create or replace function public.respond_to_reviewer_invitation(
  p_assignment_id uuid,
  p_response text,
  p_conflict_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ra record;
  v_sub record;
  v_stage text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_response not in ('Accepted', 'Declined', 'Conflict') then
    raise exception 'Invalid invitation response.';
  end if;
  if p_response = 'Conflict' and length(trim(coalesce(p_conflict_note, ''))) = 0 then
    raise exception 'Please describe the conflict of interest.';
  end if;

  select * into v_ra from public.reviewer_assignments
  where id = p_assignment_id and reviewer_id = v_uid;
  if not found then raise exception 'Assignment not found.'; end if;
  if v_ra.response <> 'Invited' then
    raise exception 'You have already responded to this invitation.';
  end if;

  select id, programme_code into v_sub from public.submissions where id = v_ra.submission_id;

  update public.reviewer_assignments
  set response = p_response,
      conflict_note = nullif(trim(coalesce(p_conflict_note, '')), ''),
      responded_at = now()
  where id = p_assignment_id;

  v_stage := public.refresh_submission_review_stage(v_ra.submission_id);

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, v_ra.submission_id, 'reviewer.responded', jsonb_build_object('response', p_response, 'round', v_ra.round));

  return jsonb_build_object('response', p_response, 'stage', v_stage);
end;
$$;

-- 10. Reviewer: Save draft
create or replace function public.save_review_draft(
  p_assignment_id uuid,
  p_scores jsonb,
  p_author_comments text,
  p_chair_comments text,
  p_recommendation text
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
  if not exists (
    select 1 from public.reviewer_assignments
    where id = p_assignment_id and reviewer_id = v_uid and response = 'Accepted'
  ) then
    raise exception 'Accepted reviewer assignment required.';
  end if;

  insert into public.review_drafts (assignment_id, scores, author_comments, chair_comments, recommendation, updated_at)
  values (p_assignment_id, coalesce(p_scores, '{}'::jsonb), coalesce(p_author_comments, ''), coalesce(p_chair_comments, ''), p_recommendation, now())
  on conflict (assignment_id) do update set
    scores = excluded.scores,
    author_comments = excluded.author_comments,
    chair_comments = excluded.chair_comments,
    recommendation = excluded.recommendation,
    updated_at = now();
end;
$$;

-- 11. Reviewer: Submit structured review
create or replace function public.submit_review(
  p_assignment_id uuid,
  p_scores jsonb,
  p_author_comments text,
  p_chair_comments text,
  p_recommendation text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ra record;
  v_sub record;
  v_review_id uuid;
  v_stage text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_recommendation not in ('Accept', 'Minor revision', 'Major revision', 'Reject') then
    raise exception 'Invalid recommendation.';
  end if;
  if length(trim(coalesce(p_author_comments, ''))) < 10 then
    raise exception 'Please provide constructive comments for the author.';
  end if;

  select * into v_ra from public.reviewer_assignments
  where id = p_assignment_id and reviewer_id = v_uid and response = 'Accepted';
  if not found then
    raise exception 'Accepted reviewer assignment not found.';
  end if;

  select * into v_sub from public.submissions where id = v_ra.submission_id;
  if v_sub.stage <> 'In review' or v_ra.round <> v_sub.current_round then
    raise exception 'This manuscript is not currently open for review in round %.', v_ra.round;
  end if;

  if exists (select 1 from public.reviews where assignment_id = p_assignment_id) then
    raise exception 'A review has already been submitted for this assignment.';
  end if;

  insert into public.reviews (assignment_id, scores, author_comments, recommendation)
  values (p_assignment_id, p_scores, trim(p_author_comments), p_recommendation)
  returning id into v_review_id;

  if length(trim(coalesce(p_chair_comments, ''))) > 0 then
    insert into public.review_chair_notes (review_id, chair_comments, updated_by)
    values (v_review_id, trim(p_chair_comments), v_uid);
  end if;

  delete from public.review_drafts where assignment_id = p_assignment_id;

  v_stage := public.refresh_submission_review_stage(v_ra.submission_id);

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, v_ra.submission_id, 'review.submitted', jsonb_build_object('round', v_ra.round, 'recommendation', p_recommendation));

  return jsonb_build_object('review_id', v_review_id, 'stage', v_stage);
end;
$$;

-- 12. Chair / Editor / Admin: Screening check
create or replace function public.record_screening(
  p_submission_id uuid,
  p_outcome text,
  p_note text default null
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
  if p_outcome not in ('Complete and in scope', 'Return for correction', 'Clarify scope with author') then
    raise exception 'Invalid screening outcome.';
  end if;
  if p_outcome <> 'Complete and in scope' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Screening notes are required when returning a submission.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if v_sub.stage <> 'Screening' then
    raise exception 'Submission is not in Screening stage.';
  end if;
  if not public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'admin'], v_sub.track_id) then
    raise exception 'Staff role required for this track or programme.';
  end if;

  v_next_stage := case when p_outcome = 'Complete and in scope' then 'In review' else 'Corrections requested' end;

  update public.submissions
  set stage = v_next_stage,
      screening_note = nullif(trim(coalesce(p_note, '')), ''),
      decision_message = case when v_next_stage = 'Corrections requested' then trim(p_note) else decision_message end,
      updated_at = now()
  where id = p_submission_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'screening.recorded', jsonb_build_object('outcome', p_outcome, 'stage', v_next_stage));

  if v_next_stage = 'Corrections requested' then
    select email into v_author_email from public.submission_authors
    where submission_id = p_submission_id and is_corresponding = true limit 1;
    if v_author_email is not null and v_author_email <> '' then
      insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
      values (v_sub.programme_code, p_submission_id, v_author_email, 'corrections_requested');
    end if;
  end if;

  return v_next_stage;
end;
$$;

-- 13. Chair / Editor / Admin: Invite reviewer
create or replace function public.invite_reviewer(
  p_submission_id uuid,
  p_reviewer_id uuid,
  p_note text default null,
  p_due_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_assignment_id uuid;
  v_reviewer_email text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if v_sub.stage not in ('In review', 'Recommendation') then
    raise exception 'Reviewers can only be invited when a paper is In review or Recommendation.';
  end if;
  if not public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'admin'], v_sub.track_id) then
    raise exception 'Staff role required to invite reviewers.';
  end if;
  if v_sub.stage = 'Recommendation' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Please explain why an additional review is being requested.';
  end if;
  if exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = p_reviewer_id) then
    raise exception 'An author of this manuscript cannot be invited as a reviewer.';
  end if;
  if not exists (
    select 1 from public.programme_roles
    where user_id = p_reviewer_id and programme_code = v_sub.programme_code and role = 'reviewer'
  ) then
    raise exception 'Selected user does not hold a reviewer role for %.', v_sub.programme_code;
  end if;

  insert into public.reviewer_assignments (
    submission_id, reviewer_id, round, response, invitation_note, assigned_by, due_at
  ) values (
    p_submission_id, p_reviewer_id, v_sub.current_round, 'Invited',
    nullif(trim(coalesce(p_note, '')), ''), v_uid,
    coalesce(p_due_at, now() + interval '14 days')
  )
  on conflict (submission_id, reviewer_id, round) do update set
    response = 'Invited',
    conflict_note = null,
    invitation_note = excluded.invitation_note,
    assigned_by = v_uid,
    invited_at = now(),
    responded_at = null,
    due_at = excluded.due_at
  returning id into v_assignment_id;

  if v_sub.stage = 'Recommendation' then
    update public.submissions set stage = 'In review', updated_at = now() where id = p_submission_id;
  end if;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'reviewer.invited', jsonb_build_object('reviewer_id', p_reviewer_id, 'round', v_sub.current_round));

  select email into v_reviewer_email from auth.users where id = p_reviewer_id;
  if v_reviewer_email is not null and v_reviewer_email <> '' then
    insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
    values (v_sub.programme_code, p_submission_id, v_reviewer_email, 'reviewer_invited');
  end if;

  return v_assignment_id;
end;
$$;

-- 14. AICIC Track Chair: Record recommendation
create or replace function public.record_chair_recommendation(
  p_submission_id uuid,
  p_recommendation text,
  p_rationale text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_recommendation not in ('Accept', 'Minor revision', 'Major revision', 'Reject') then
    raise exception 'Invalid recommendation.';
  end if;
  if length(trim(coalesce(p_rationale, ''))) < 10 then
    raise exception 'Please provide a reasoned rationale for the committee.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if v_sub.programme_code <> 'AICIC' then
    raise exception 'Chair recommendations apply only to AICIC conference submissions.';
  end if;
  if v_sub.stage <> 'Recommendation' then
    raise exception 'Submission is not ready for Chair recommendation.';
  end if;
  if not public.has_programme_role('AICIC', array['chair', 'admin'], v_sub.track_id) then
    raise exception 'Track Chair or Admin access required.';
  end if;

  update public.submissions
  set chair_recommendation = p_recommendation,
      chair_rationale = trim(p_rationale),
      stage = 'Decision recorded',
      updated_at = now()
  where id = p_submission_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, 'AICIC', p_submission_id, 'chair.recommended', jsonb_build_object('recommendation', p_recommendation, 'round', v_sub.current_round));
end;
$$;

-- 15. Committee (AICIC Admin) or Journal Editor (AJIC): Record final decision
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
    if not public.has_programme_role('AICIC', array['admin']) then
      raise exception 'Only an AICIC Administrator may record the formal committee decision.';
    end if;
    if v_sub.stage <> 'Decision recorded' or v_sub.chair_recommendation is null then
      raise exception 'A Track Chair recommendation is required before recording the committee decision.';
    end if;
  else
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'AJIC Editor or Administrator access required.';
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

-- 16. Author: Submit follow-up (Correction, Revision, or Final camera-ready files)
create or replace function public.submit_author_followup(
  p_submission_id uuid,
  p_message text,
  p_file_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_kind text;
  v_next_stage text;
  v_next_round integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if length(trim(coalesce(p_message, ''))) < 5 then
    raise exception 'Please describe your changes or final materials.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if not exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = v_uid) then
    raise exception 'Only an author of this submission can submit a follow-up.';
  end if;

  if v_sub.stage = 'Corrections requested' then
    v_kind := 'Correction';
    v_next_stage := 'Screening';
    v_next_round := v_sub.current_round;
  elsif v_sub.stage = 'Revision requested' then
    v_kind := 'Revision';
    v_next_stage := 'In review';
    v_next_round := v_sub.current_round + 1;
  elsif v_sub.stage = 'Accepted' then
    v_kind := 'Final files';
    v_next_stage := 'Final files received';
    v_next_round := v_sub.current_round;
  else
    raise exception 'No author follow-up is currently requested for this submission.';
  end if;

  insert into public.author_responses (submission_id, round, kind, message, file_id, created_by)
  values (p_submission_id, v_next_round, v_kind, trim(p_message), p_file_id, v_uid);

  update public.submissions
  set stage = v_next_stage,
      current_round = v_next_round,
      chair_recommendation = case when v_kind = 'Revision' then null else chair_recommendation end,
      chair_rationale = case when v_kind = 'Revision' then null else chair_rationale end,
      final_decision = case when v_kind = 'Final files' then final_decision else null end,
      updated_at = now()
  where id = p_submission_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'author.followup', jsonb_build_object('kind', v_kind, 'round', v_next_round));

  return v_next_stage;
end;
$$;

-- 17. Optional AICIC -> AJIC invitation pathway (separate journal submission)
create or replace function public.invite_to_ajic(
  p_submission_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_author_email text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_sub from public.submissions where id = p_submission_id;
  if not found or v_sub.programme_code <> 'AICIC' then
    raise exception 'Only AICIC submissions can be invited to AJIC.';
  end if;
  if not public.has_programme_role('AICIC', array['admin', 'chair'], v_sub.track_id) then
    raise exception 'AICIC staff access required.';
  end if;
  if v_sub.stage not in ('Accepted', 'Final files received') then
    raise exception 'Only accepted AICIC papers can receive an optional AJIC invitation.';
  end if;

  update public.submissions
  set ajic_invitation_status = 'Invited',
      ajic_invitation_note = trim(coalesce(p_note, 'You are invited to submit an extended version to AJIC for independent journal review.')),
      updated_at = now()
  where id = p_submission_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, 'AICIC', p_submission_id, 'ajic.invited', jsonb_build_object('note', p_note));

  select email into v_author_email from public.submission_authors
  where submission_id = p_submission_id and is_corresponding = true limit 1;
  if v_author_email is not null and v_author_email <> '' then
    insert into public.notification_outbox (programme_code, submission_id, recipient, template_key)
    values ('AJIC', p_submission_id, v_author_email, 'ajic_invitation');
  end if;
end;
$$;

-- 18. Staff Directory & Role Management RPCs
create or replace function public.list_programme_reviewers(p_programme text)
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
  if not public.has_programme_role(p_programme, array['chair', 'editor', 'admin']) then
    raise exception 'Staff access required.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', r.user_id,
    'display_name', coalesce(p.display_name, split_part(u.email, '@', 1)),
    'affiliation', p.affiliation,
    'email', u.email
  ) order by coalesce(p.display_name, u.email)), '[]'::jsonb)
  into v_result
  from public.programme_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.user_id = r.user_id
  where r.programme_code = p_programme and r.role = 'reviewer';

  return v_result;
end;
$$;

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
        'track_name', t.name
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

  insert into public.programme_roles (user_id, programme_code, role, track_id, granted_by)
  values (p_target_user_id, p_programme, p_role, case when p_role = 'chair' then p_track_id else null end, v_uid)
  on conflict do nothing
  returning id into v_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, p_programme, 'role.granted', jsonb_build_object('target_user_id', p_target_user_id, 'role', p_role, 'track_id', p_track_id));

  return v_id;
end;
$$;

create or replace function public.revoke_programme_role(p_role_id uuid)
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
  select * into v_row from public.programme_roles where id = p_role_id;
  if not found then raise exception 'Role assignment not found.'; end if;
  if not public.has_programme_role(v_row.programme_code, array['admin']) then
    raise exception 'Administrator role for % is required.', v_row.programme_code;
  end if;
  if v_row.user_id = v_uid and v_row.role = 'admin' then
    raise exception 'You cannot revoke your own administrator role.';
  end if;

  delete from public.programme_roles where id = p_role_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, v_row.programme_code, 'role.revoked', jsonb_build_object('target_user_id', v_row.user_id, 'role', v_row.role));
end;
$$;

create or replace function public.upsert_track(
  p_programme text,
  p_name text,
  p_active boolean default true,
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
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Track name is required.';
  end if;

  if p_track_id is not null then
    update public.tracks set name = trim(p_name), active = p_active
    where id = p_track_id and programme_code = p_programme
    returning id into v_id;
  else
    insert into public.tracks (programme_code, name, active)
    values (p_programme, trim(p_name), p_active)
    returning id into v_id;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, p_programme, 'track.upserted', jsonb_build_object('track_id', v_id, 'name', trim(p_name), 'active', p_active));

  return v_id;
end;
$$;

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
  values (v_uid, p_programme, 'settings.updated', jsonb_build_object('deadline_at', p_deadline_at));
end;
$$;

-- Restrict execution of authenticated workflow RPCs
revoke all on function
  public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid),
  public.register_submission_file(uuid, text, text, text, text, bigint),
  public.get_reviewer_coi_preview(uuid),
  public.respond_to_reviewer_invitation(uuid, text, text),
  public.save_review_draft(uuid, jsonb, text, text, text),
  public.submit_review(uuid, jsonb, text, text, text),
  public.record_screening(uuid, text, text),
  public.invite_reviewer(uuid, uuid, text, timestamptz),
  public.record_chair_recommendation(uuid, text, text),
  public.record_final_decision(uuid, text, text),
  public.submit_author_followup(uuid, text, uuid),
  public.invite_to_ajic(uuid, text),
  public.list_programme_reviewers(text),
  public.list_portal_users(),
  public.grant_programme_role(uuid, text, text, uuid),
  public.revoke_programme_role(uuid),
  public.upsert_track(text, text, boolean, uuid),
  public.update_programme_settings(text, timestamptz, jsonb, jsonb, jsonb)
from public, anon;

grant execute on function
  public.create_submission(text, uuid, text, text, text, text, integer, boolean, jsonb, uuid),
  public.register_submission_file(uuid, text, text, text, text, bigint),
  public.get_reviewer_coi_preview(uuid),
  public.respond_to_reviewer_invitation(uuid, text, text),
  public.save_review_draft(uuid, jsonb, text, text, text),
  public.submit_review(uuid, jsonb, text, text, text),
  public.record_screening(uuid, text, text),
  public.invite_reviewer(uuid, uuid, text, timestamptz),
  public.record_chair_recommendation(uuid, text, text),
  public.record_final_decision(uuid, text, text),
  public.submit_author_followup(uuid, text, uuid),
  public.invite_to_ajic(uuid, text),
  public.list_programme_reviewers(text),
  public.list_portal_users(),
  public.grant_programme_role(uuid, text, text, uuid),
  public.revoke_programme_role(uuid),
  public.upsert_track(text, text, boolean, uuid),
  public.update_programme_settings(text, timestamptz, jsonb, jsonb, jsonb)
to authenticated;
