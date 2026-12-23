-- Security Audit Hardening Migration
-- Patches:
-- 1. CRITICAL: Restrict confirm_submission_payment exclusively to service_role (blocks direct client RPC spoofing)
-- 2. CRITICAL: Enforce caller authorization inside run_originality_check (blocks IDOR scans)
-- 3. HIGH: Enforce strict submission-UUID object_path prefix & anti-traversal inside register_submission_file
-- 4. HIGH: Tighten profiles RLS to programme-scoped staff access

-- 1. Lock down confirm_submission_payment to service_role ONLY
create or replace function public.confirm_submission_payment(
  p_reference text,
  p_amount_kobo bigint,
  p_currency text,
  p_channel text default null,
  p_paid_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
begin
  -- Defence-in-depth: only server-side service_role may confirm payments after Paystack API / HMAC verification
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Forbidden: payment confirmation requires server-side verification.';
  end if;

  select * into v_pay from public.payments where reference = p_reference;
  if not found then raise exception 'Payment record not found.'; end if;
  if v_pay.status = 'paid' then
    return jsonb_build_object('submission_id', v_pay.submission_id, 'status', 'paid');
  end if;
  if p_amount_kobo < v_pay.amount_kobo or upper(coalesce(p_currency, '')) <> upper(v_pay.currency) then
    raise exception 'Verified payment amount or currency does not match expected fee.';
  end if;

  update public.payments
  set status = 'paid',
      channel = left(coalesce(p_channel, 'paystack'), 60),
      paid_at = coalesce(p_paid_at, now()),
      updated_at = now()
  where id = v_pay.id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_pay.user_id, v_pay.programme_code, v_pay.submission_id, 'payment.verified',
    jsonb_build_object('reference', p_reference, 'amount_kobo', p_amount_kobo, 'currency', p_currency, 'channel', p_channel));

  return jsonb_build_object('submission_id', v_pay.submission_id, 'status', 'paid');
end;
$$;

revoke all on function public.confirm_submission_payment(text, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.confirm_submission_payment(text, bigint, text, text, timestamptz) to service_role;

-- 2. Enforce strict authorization inside run_originality_check (prevents IDOR)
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
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;

  if not (
    exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = v_uid)
    or public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'committee', 'production', 'admin'], v_sub.track_id)
  ) then
    raise exception 'Not authorized to run originality checks on this submission.';
  end if;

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

-- 3. Enforce strict submission-UUID prefix & anti-traversal inside register_submission_file
create or replace function public.register_submission_file(
  p_submission_id uuid,
  p_file_kind text,
  p_object_path text,
  p_original_name text,
  p_media_type text,
  p_size_bytes bigint,
  p_sha256_hash text default null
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
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select id, programme_code, track_id, current_round into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;

  if not (
    exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = v_uid)
    or public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'committee', 'production', 'admin'], v_sub.track_id)
  ) then
    raise exception 'Not authorized to upload files for this submission.';
  end if;

  if p_object_path is null
    or p_object_path not like (p_submission_id::text || '/%')
    or position('..' in p_object_path) > 0
    or position('\' in p_object_path) > 0
  then
    raise exception 'Invalid storage object path.';
  end if;

  if p_file_kind not in ('manuscript', 'revision', 'final', 'supplementary') then raise exception 'Invalid file kind.'; end if;
  if p_size_bytes <= 0 or p_size_bytes > 26214400 then raise exception 'File size must be between 1 byte and 25 MB.'; end if;

  insert into public.submission_files (
    submission_id, uploaded_by, file_kind, round, object_path, original_name, media_type, size_bytes, sha256_hash
  ) values (
    p_submission_id, v_uid, p_file_kind, v_sub.current_round, p_object_path, left(trim(p_original_name), 255), p_media_type, p_size_bytes, p_sha256_hash
  ) returning id into v_file_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'file.uploaded', jsonb_build_object('file_id', v_file_id, 'kind', p_file_kind, 'sha256', p_sha256_hash));

  return v_file_id;
end;
$$;

-- 4. Tighten profiles_read_self_or_staff to programme-scoped least privilege
drop policy if exists profiles_read_self_or_staff on public.profiles;
create policy profiles_read_self_or_staff on public.profiles
for select to authenticated using (
  user_id = (select auth.uid())
  or public.has_programme_role('AICIC', array['admin'])
  or public.has_programme_role('AJIC', array['admin'])
  or exists (
    select 1
    from public.programme_roles target_role
    join public.programme_roles staff_role
      on staff_role.programme_code = target_role.programme_code
    where target_role.user_id = profiles.user_id
      and staff_role.user_id = (select auth.uid())
      and staff_role.role in ('chair', 'editor', 'committee', 'production')
  )
);
