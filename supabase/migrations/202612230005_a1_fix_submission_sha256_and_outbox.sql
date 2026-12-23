-- A1 Surgical Fix: Ensure submission_files.sha256_hash exists, fix outbox delivery status tracking,
-- and add safe zero-orphan rollback when a submission's initial file upload fails.
-- Safe and idempotent to run regardless of whether 202612220003 was previously applied.

-- 1. Ensure sha256_hash column & index exist on public.submission_files
alter table public.submission_files
  add column if not exists sha256_hash text;

create index if not exists submission_files_sha256_idx
  on public.submission_files (sha256_hash)
  where sha256_hash is not null;

-- 2. Ensure register_submission_file accepts p_sha256_hash and enforces strict path prefix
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

revoke all on function public.register_submission_file(uuid, text, text, text, text, bigint, text) from public, anon;
grant execute on function public.register_submission_file(uuid, text, text, text, text, bigint, text) to authenticated;

-- 3. Zero-orphan rollback RPC: removes a brand-new submission only if created by caller within 10 minutes with 0 attached files
create or replace function public.cancel_unattached_submission(p_submission_id uuid)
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

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then return; end if;

  if not exists (
    select 1 from public.submission_authors
    where submission_id = p_submission_id and user_id = v_uid and is_corresponding = true
  ) then
    raise exception 'Not authorized.';
  end if;

  if v_sub.submitted_at < now() - interval '10 minutes' then
    return;
  end if;

  if exists (select 1 from public.submission_files where submission_id = p_submission_id) then
    return;
  end if;

  delete from public.notification_outbox where submission_id = p_submission_id;
  delete from public.submissions where id = p_submission_id;
end;
$$;

revoke all on function public.cancel_unattached_submission(uuid) from public, anon;
grant execute on function public.cancel_unattached_submission(uuid) to authenticated;

-- 4. Update notification_outbox status after email dispatch attempt (prevents items staying stuck in 'queued')
create or replace function public.record_outbox_delivery(
  p_submission_id uuid,
  p_template_key text,
  p_status text,
  p_failure_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_outbox_id uuid;
begin
  if v_uid is null then return; end if;
  if p_status not in ('sent', 'failed') then return; end if;
  if not public.can_access_submission(p_submission_id) then return; end if;

  select id into v_outbox_id
  from public.notification_outbox
  where submission_id = p_submission_id
    and template_key = p_template_key
    and status = 'queued'
  order by created_at desc
  limit 1;

  if v_outbox_id is not null then
    update public.notification_outbox
    set status = p_status,
        sent_at = case when p_status = 'sent' then now() else sent_at end,
        failure_code = left(nullif(trim(coalesce(p_failure_code, '')), ''), 160)
    where id = v_outbox_id;
  end if;
end;
$$;

revoke all on function public.record_outbox_delivery(uuid, text, text, text) from public, anon;
grant execute on function public.record_outbox_delivery(uuid, text, text, text) to authenticated;
