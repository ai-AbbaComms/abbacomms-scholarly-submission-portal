-- =============================================================================
-- Phase 2 Hardening: DB-Level Duplicate/Overlap Screening Hard Block + Official 6 AJIC Categories
-- =============================================================================
-- 1. Enforces mandatory resolution of 'Pending review' / 'Rejected as duplicate'
--    similarity_flags inside record_screening, record_chair_recommendation, and
--    record_final_decision (matching upsert_production_record).
-- 2. Syncs public.programme_settings.categories for AJIC to all 6 official
--    article types published at https://abbacomms.com/ajic/guidelines/.
-- Safe & idempotent to run in Supabase SQL Editor.

-- 1. Hard-block advancing screening while overlap flags are unresolved or rejected as duplicate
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
  v_blocking_flags integer;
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

  if p_outcome = 'Complete and in scope' then
    select count(*) into v_blocking_flags
    from public.similarity_flags
    where submission_id = p_submission_id
      and status in ('Pending review', 'Rejected as duplicate');
    if v_blocking_flags > 0 then
      raise exception 'Cannot advance screening while % unresolved or duplicate-rejected overlap flag(s) remain.', v_blocking_flags;
    end if;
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

-- 2. Hard-block non-rejection Chair recommendations while overlap flags remain blocking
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
  v_blocking_flags integer;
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

  if p_recommendation <> 'Reject' then
    select count(*) into v_blocking_flags
    from public.similarity_flags
    where submission_id = p_submission_id
      and status in ('Pending review', 'Rejected as duplicate');
    if v_blocking_flags > 0 then
      raise exception 'Cannot recommend % while % unresolved or duplicate-rejected overlap flag(s) remain.', p_recommendation, v_blocking_flags;
    end if;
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

-- 3. Hard-block final Acceptance while overlap flags remain blocking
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
  v_blocking_flags integer;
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

  if p_decision = 'Accept' then
    select count(*) into v_blocking_flags
    from public.similarity_flags
    where submission_id = p_submission_id
      and status in ('Pending review', 'Rejected as duplicate');
    if v_blocking_flags > 0 then
      raise exception 'Cannot accept submission while % unresolved or duplicate-rejected overlap flag(s) remain.', v_blocking_flags;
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

-- 4. Sync AJIC official 6 article categories from abbacomms.com/ajic/guidelines/
update public.programme_settings
set categories = '["Research article","Review paper","Case study","Policy brief","Commentary","Summit and special report"]'::jsonb,
    updated_at = now()
where programme_code = 'AJIC';

-- Verification query
select programme_code, categories from public.programme_settings order by programme_code;
