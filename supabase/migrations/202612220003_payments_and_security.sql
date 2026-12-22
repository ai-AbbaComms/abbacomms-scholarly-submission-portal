-- Phase 3: Paystack Payments, Fee Configuration, Waivers & SHA-256 File Integrity
-- Apply after 202612220002_support_tickets.sql

-- 1. Add fee settings to programme_settings and SHA-256 hash to submission_files
alter table public.programme_settings
  add column if not exists fee_required boolean not null default false,
  add column if not exists submission_fee_kobo bigint not null default 0 check (submission_fee_kobo >= 0),
  add column if not exists currency text not null default 'NGN' check (currency in ('NGN', 'USD'));

alter table public.submission_files
  add column if not exists sha256_hash text;

-- Update support_tickets category constraint to include Payment & Billing
alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
  check (category in ('Submission Issue', 'Account & Login', 'Peer Review', 'Payment & Billing', 'Technical Bug', 'General Inquiry'));

-- Update create_support_ticket to allow Payment & Billing
create or replace function public.create_support_ticket(
  p_name text,
  p_email text,
  p_category text,
  p_subject text,
  p_message text,
  p_page_url text default null,
  p_chat_context jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_num bigint;
  v_ref text;
  v_id uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Please enter your name.'; end if;
  if length(trim(coalesce(p_email, ''))) < 5 or position('@' in p_email) = 0 then raise exception 'Please enter a valid email address.'; end if;
  if p_category not in ('Submission Issue', 'Account & Login', 'Peer Review', 'Payment & Billing', 'Technical Bug', 'General Inquiry') then
    raise exception 'Invalid support category.';
  end if;
  if length(trim(coalesce(p_subject, ''))) < 3 then raise exception 'Please enter a brief subject for your request.'; end if;
  if length(trim(coalesce(p_message, ''))) < 10 then raise exception 'Please describe your issue in at least 10 characters.'; end if;

  v_num := nextval('public.support_ticket_number_seq');
  v_ref := 'SUP-' || lpad(v_num::text, 4, '0');

  insert into public.support_tickets (
    reference, user_id, requester_name, requester_email, category, subject, message, page_url, chat_context
  ) values (
    v_ref, v_uid, left(trim(p_name), 120), left(trim(p_email), 200), p_category,
    left(trim(p_subject), 200), left(trim(p_message), 4000),
    nullif(left(trim(coalesce(p_page_url, '')), 300), ''),
    coalesce(p_chat_context, '[]'::jsonb)
  ) returning id into v_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, 'AICIC', 'support.ticket_created', jsonb_build_object('reference', v_ref, 'category', p_category));

  return jsonb_build_object('id', v_id, 'reference', v_ref);
end;
$$;

-- Update register_submission_file to optionally record SHA-256 file integrity hash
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
    or public.has_programme_role(v_sub.programme_code, array['chair', 'editor', 'admin'], v_sub.track_id)
  ) then
    raise exception 'Not authorized to upload files for this submission.';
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

-- 2. Payments table (Paystack transactions & authorized fee waivers)
create table if not exists public.payments (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  programme_code text not null references public.programmes(code),
  reference text not null unique,
  amount_kobo bigint not null check (amount_kobo >= 0),
  currency text not null default 'NGN',
  status text not null default 'initialized' check (status in ('initialized', 'paid', 'failed', 'waived')),
  channel text,
  waiver_reason text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_submission_idx on public.payments (submission_id, created_at desc);
create index if not exists payments_reference_idx on public.payments (reference);

alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

drop policy if exists payments_read_owner_or_admin on public.payments;
create policy payments_read_owner_or_admin on public.payments
for select to authenticated using (
  user_id = (select auth.uid())
  or public.has_programme_role(programme_code, array['admin'])
);

-- Initialize a payment using the authoritative fee stored in programme_settings
create or replace function public.initialize_submission_payment(
  p_submission_id uuid,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_settings record;
  v_payment_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select id, programme_code, reference into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if not exists (select 1 from public.submission_authors where submission_id = p_submission_id and user_id = v_uid) then
    raise exception 'Only an author of this submission can initiate payment.';
  end if;
  if exists (select 1 from public.payments where submission_id = p_submission_id and status in ('paid', 'waived')) then
    raise exception 'Payment for this submission has already been completed or waived.';
  end if;

  select fee_required, submission_fee_kobo, currency into v_settings
  from public.programme_settings where programme_code = v_sub.programme_code;

  if not found or not v_settings.fee_required or v_settings.submission_fee_kobo <= 0 then
    raise exception 'No payment fee is currently configured for %.', v_sub.programme_code;
  end if;

  insert into public.payments (
    submission_id, user_id, programme_code, reference, amount_kobo, currency, status
  ) values (
    p_submission_id, v_uid, v_sub.programme_code, p_reference, v_settings.submission_fee_kobo, v_settings.currency, 'initialized'
  ) returning id into v_payment_id;

  return jsonb_build_object(
    'payment_id', v_payment_id,
    'amount_kobo', v_settings.submission_fee_kobo,
    'currency', v_settings.currency,
    'programme_code', v_sub.programme_code,
    'submission_reference', v_sub.reference
  );
end;
$$;

-- Confirm payment after server-side Paystack verification or HMAC-SHA512 webhook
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

-- Admin: Grant authorized fee waiver
create or replace function public.grant_fee_waiver(
  p_submission_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_author_uid uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select id, programme_code into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;
  if not public.has_programme_role(v_sub.programme_code, array['admin']) then
    raise exception 'Administrator role required to grant fee waivers.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Please provide a brief reason for this fee waiver.';
  end if;

  select user_id into v_author_uid from public.submission_authors
  where submission_id = p_submission_id and user_id is not null order by author_order asc limit 1;

  insert into public.payments (
    submission_id, user_id, programme_code, reference, amount_kobo, currency, status, waiver_reason, paid_at
  ) values (
    p_submission_id, coalesce(v_author_uid, v_uid), v_sub.programme_code,
    'WAIVER-' || substr(replace(extensions.gen_random_uuid()::text, '-', ''), 1, 12),
    0, 'NGN', 'waived', trim(p_reason), now()
  );

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_sub.programme_code, p_submission_id, 'payment.waived', jsonb_build_object('reason', trim(p_reason)));
end;
$$;

-- Admin: Configure programme submission fee
create or replace function public.update_programme_fee(
  p_programme text,
  p_fee_required boolean,
  p_submission_fee_kobo bigint,
  p_currency text default 'NGN'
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
  public.initialize_submission_payment(uuid, text),
  public.confirm_submission_payment(text, bigint, text, text, timestamptz),
  public.grant_fee_waiver(uuid, text),
  public.update_programme_fee(text, boolean, bigint, text)
from public, anon;

grant execute on function
  public.initialize_submission_payment(uuid, text),
  public.confirm_submission_payment(text, bigint, text, text, timestamptz),
  public.grant_fee_waiver(uuid, text),
  public.update_programme_fee(text, boolean, bigint, text)
to authenticated;

-- Allow webhook route (running with anon key after HMAC-SHA512 verification) to call confirm_submission_payment
grant execute on function public.confirm_submission_payment(text, bigint, text, text, timestamptz) to anon;
