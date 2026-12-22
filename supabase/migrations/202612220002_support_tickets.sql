-- Phase 2: Support Tickets & Human Escalation for AbbaComms Scholarly Portal
-- Apply after 202612220001_workflow_rpcs_and_seeds.sql

create sequence if not exists public.support_ticket_number_seq start 1;

create table if not exists public.support_tickets (
  id uuid primary key default extensions.gen_random_uuid(),
  reference text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  requester_name text not null,
  requester_email text not null,
  category text not null check (category in ('Submission Issue', 'Account & Login', 'Peer Review', 'Technical Bug', 'General Inquiry')),
  subject text not null,
  message text not null,
  page_url text,
  chat_context jsonb not null default '[]'::jsonb,
  status text not null default 'Open' check (status in ('Open', 'In Progress', 'Resolved', 'Closed')),
  admin_response text,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_status_idx on public.support_tickets (status, created_at desc);
create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);

alter table public.support_tickets enable row level security;

revoke all on public.support_tickets from anon, authenticated;
grant select on public.support_tickets to authenticated;

drop policy if exists support_tickets_read_own_or_admin on public.support_tickets;
create policy support_tickets_read_own_or_admin on public.support_tickets
for select to authenticated using (
  user_id = (select auth.uid())
  or public.has_programme_role('AICIC', array['admin'])
  or public.has_programme_role('AJIC', array['admin'])
);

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
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Please enter your name.';
  end if;
  if length(trim(coalesce(p_email, ''))) < 5 or position('@' in p_email) = 0 then
    raise exception 'Please enter a valid email address.';
  end if;
  if p_category not in ('Submission Issue', 'Account & Login', 'Peer Review', 'Technical Bug', 'General Inquiry') then
    raise exception 'Invalid support category.';
  end if;
  if length(trim(coalesce(p_subject, ''))) < 3 then
    raise exception 'Please enter a brief subject for your request.';
  end if;
  if length(trim(coalesce(p_message, ''))) < 10 then
    raise exception 'Please describe your issue in at least 10 characters.';
  end if;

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
  values (v_uid, 'AICIC', 'support.ticket_created', jsonb_build_object('reference', v_ref, 'category', p_category, 'email', left(trim(p_email), 200)));

  return jsonb_build_object('id', v_id, 'reference', v_ref);
end;
$$;

create or replace function public.respond_support_ticket(
  p_ticket_id uuid,
  p_status text,
  p_admin_response text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ref text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not (public.has_programme_role('AICIC', array['admin']) or public.has_programme_role('AJIC', array['admin'])) then
    raise exception 'Administrator access required.';
  end if;
  if p_status not in ('Open', 'In Progress', 'Resolved', 'Closed') then
    raise exception 'Invalid ticket status.';
  end if;

  update public.support_tickets
  set status = p_status,
      admin_response = nullif(trim(coalesce(p_admin_response, '')), ''),
      resolved_by = v_uid,
      updated_at = now()
  where id = p_ticket_id
  returning reference into v_ref;

  if not found then
    raise exception 'Support ticket not found.';
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (v_uid, 'AICIC', 'support.ticket_updated', jsonb_build_object('reference', v_ref, 'status', p_status));
end;
$$;

revoke all on function public.create_support_ticket(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_support_ticket(text, text, text, text, text, text, jsonb) to anon, authenticated;

revoke all on function public.respond_support_ticket(uuid, text, text) from public, anon;
grant execute on function public.respond_support_ticket(uuid, text, text) to authenticated;
