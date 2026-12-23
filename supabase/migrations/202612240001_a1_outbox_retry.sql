-- A1 Email Delivery Follow-up: Allow Admin to update a specific notification_outbox row after Retry/Resend
create or replace function public.update_outbox_row_status(
  p_outbox_id uuid,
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
  v_row record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_status not in ('sent', 'failed', 'queued') then raise exception 'Invalid outbox status.'; end if;

  select * into v_row from public.notification_outbox where id = p_outbox_id;
  if not found then raise exception 'Notification outbox record not found.'; end if;

  if not public.has_programme_role(v_row.programme_code, array['admin']) then
    raise exception 'Administrator access required.';
  end if;

  update public.notification_outbox
  set status = p_status,
      sent_at = case when p_status = 'sent' then now() else sent_at end,
      failure_code = left(nullif(trim(coalesce(p_failure_code, '')), ''), 240)
  where id = p_outbox_id;

  insert into public.audit_events (actor_id, programme_code, submission_id, action, details)
  values (v_uid, v_row.programme_code, v_row.submission_id, 'notification.retried',
    jsonb_build_object('outbox_id', p_outbox_id, 'status', p_status, 'failure_code', left(coalesce(p_failure_code, ''), 120)));
end;
$$;

revoke all on function public.update_outbox_row_status(uuid, text, text) from public, anon;
grant execute on function public.update_outbox_row_status(uuid, text, text) to authenticated;
