-- Initial shared portal schema for AICIC and AJIC.
-- Apply only to a new Supabase project after reviewing the launch configuration.

create extension if not exists pgcrypto with schema extensions;

create table public.programmes (
  code text primary key check (code in ('AICIC', 'AJIC')),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.programmes (code, name) values
  ('AICIC', 'AICIC Conference'), ('AJIC', 'AJIC Journal')
on conflict (code) do nothing;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  affiliation text,
  country text,
  orcid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tracks (
  id uuid primary key default extensions.gen_random_uuid(),
  programme_code text not null references public.programmes(code),
  name text not null,
  active boolean not null default true,
  unique (programme_code, name),
  unique (id, programme_code)
);

create table public.programme_roles (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  programme_code text not null references public.programmes(code),
  role text not null check (role in ('author', 'reviewer', 'chair', 'editor', 'admin')),
  track_id uuid,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  foreign key (track_id, programme_code) references public.tracks(id, programme_code),
  check ((role = 'chair' and track_id is not null) or (role <> 'chair' and track_id is null)),
  check (role <> 'editor' or programme_code = 'AJIC'),
  check (role <> 'chair' or programme_code = 'AICIC')
);
create unique index programme_roles_unique_scope_idx
  on public.programme_roles (user_id, programme_code, role, coalesce(track_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.programme_settings (
  programme_code text primary key references public.programmes(code),
  timezone text not null default 'Africa/Lagos',
  deadline_at timestamptz,
  categories jsonb not null default '[]'::jsonb check (jsonb_typeof(categories) = 'array'),
  review_policy jsonb not null default '{"target":2,"thirdReview":"chair-requested","anonymity":"committee-configurable","criteria":[]}'::jsonb,
  notification_templates jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default extensions.gen_random_uuid(),
  reference text not null unique,
  programme_code text not null references public.programmes(code),
  track_id uuid not null,
  category text not null,
  title text not null,
  abstract text not null,
  keywords text not null default '',
  stage text not null default 'Screening' check (stage in (
    'Screening', 'Corrections requested', 'In review', 'Recommendation',
    'Decision recorded', 'Revision requested', 'Accepted', 'Rejected', 'Final files received'
  )),
  current_round integer not null default 1 check (current_round > 0),
  screening_note text,
  chair_recommendation text check (chair_recommendation is null or chair_recommendation in ('Accept','Minor revision','Major revision','Reject')),
  chair_rationale text,
  final_decision text check (final_decision is null or final_decision in ('Accept','Minor revision','Major revision','Reject')),
  decision_message text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (track_id, programme_code) references public.tracks(id, programme_code),
  check (programme_code <> 'AJIC' or chair_recommendation is null)
);

create table public.submission_authors (
  submission_id uuid not null references public.submissions(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  email text not null,
  affiliation text,
  author_order integer not null check (author_order > 0),
  is_corresponding boolean not null default false,
  primary key (submission_id, author_order),
  unique (submission_id, user_id)
);

create table public.submission_files (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id),
  file_kind text not null check (file_kind in ('manuscript','revision','final','supplementary')),
  round integer not null default 1 check (round > 0),
  object_path text not null unique,
  original_name text not null,
  media_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);

create table public.reviewer_assignments (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id),
  round integer not null default 1 check (round > 0),
  response text not null default 'Invited' check (response in ('Invited','Accepted','Declined','Conflict')),
  conflict_note text,
  invitation_note text,
  assigned_by uuid not null references auth.users(id),
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  due_at timestamptz,
  unique (submission_id, reviewer_id, round),
  check (response <> 'Conflict' or length(trim(coalesce(conflict_note,''))) > 0)
);

create table public.reviews (
  id uuid primary key default extensions.gen_random_uuid(),
  assignment_id uuid not null unique references public.reviewer_assignments(id) on delete cascade,
  scores jsonb not null check (jsonb_typeof(scores) = 'object'),
  author_comments text not null,
  recommendation text not null check (recommendation in ('Accept','Minor revision','Major revision','Reject')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Kept separate so reviewer-facing rows never contain confidential chair notes.
create table public.review_chair_notes (
  review_id uuid primary key references public.reviews(id) on delete cascade,
  chair_comments text not null default '',
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);

create table public.decisions (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  round integer not null check (round > 0),
  decision text not null check (decision in ('Accept','Minor revision','Major revision','Reject')),
  message_to_author text not null,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now()
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  programme_code text references public.programmes(code),
  submission_id uuid references public.submissions(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id uuid primary key default extensions.gen_random_uuid(),
  programme_code text not null references public.programmes(code),
  submission_id uuid references public.submissions(id) on delete set null,
  recipient text not null,
  template_key text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed','cancelled')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  failure_code text
);

create index submissions_track_stage_idx on public.submissions (programme_code, track_id, stage, updated_at desc);
create index assignments_reviewer_response_idx on public.reviewer_assignments (reviewer_id, response, due_at);
create index files_submission_round_idx on public.submission_files (submission_id, round, created_at);
create index audit_events_submission_idx on public.audit_events (submission_id, created_at desc);

-- These narrowly scoped helpers avoid recursive RLS checks. They reveal no row data.
create or replace function public.has_programme_role(p_programme text, p_roles text[], p_track uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.programme_roles r
    where r.user_id = (select auth.uid())
      and r.programme_code = p_programme
      and r.role = any(p_roles)
      and (r.track_id is null or p_track is null or r.track_id = p_track)
  );
$$;

create or replace function public.can_access_submission(p_submission uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submissions s
    where s.id = p_submission and (
      exists (select 1 from public.submission_authors a where a.submission_id=s.id and a.user_id=(select auth.uid()))
      or public.has_programme_role(s.programme_code, array['admin','editor'], s.track_id)
      or public.has_programme_role(s.programme_code, array['chair'], s.track_id)
      or exists (
        select 1 from public.reviewer_assignments ra
        where ra.submission_id=s.id and ra.reviewer_id=(select auth.uid()) and ra.response='Accepted'
      )
    )
  );
$$;

revoke all on function public.has_programme_role(text,text[],uuid) from public, anon;
revoke all on function public.can_access_submission(uuid) from public, anon;
grant execute on function public.has_programme_role(text,text[],uuid) to authenticated;
grant execute on function public.can_access_submission(uuid) to authenticated;

alter table public.programmes enable row level security;
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.programme_roles enable row level security;
alter table public.programme_settings enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_authors enable row level security;
alter table public.submission_files enable row level security;
alter table public.reviewer_assignments enable row level security;
alter table public.reviews enable row level security;
alter table public.review_chair_notes enable row level security;
alter table public.decisions enable row level security;
alter table public.audit_events enable row level security;
alter table public.notification_outbox enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.programmes to anon, authenticated;
grant select on public.profiles, public.tracks, public.programme_roles,
  public.programme_settings, public.submissions, public.submission_authors,
  public.submission_files, public.reviewer_assignments, public.reviews,
  public.review_chair_notes, public.decisions, public.audit_events,
  public.notification_outbox to authenticated;
grant insert (user_id, display_name, affiliation, country, orcid),
  update (display_name, affiliation, country, orcid, updated_at)
  on public.profiles to authenticated;

create policy programmes_read_active on public.programmes for select to anon, authenticated using (active);
create policy profiles_read_self_or_staff on public.profiles for select to authenticated using (
  user_id=(select auth.uid()) or exists (
    select 1 from public.submission_authors a join public.submissions s on s.id=a.submission_id
    where a.user_id=profiles.user_id and public.can_access_submission(s.id)
      and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id)
  )
);
create policy profiles_insert_self on public.profiles for insert to authenticated with check (user_id=(select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy tracks_read_programme on public.tracks for select to authenticated using (
  public.has_programme_role(programme_code,array['author','reviewer','chair','editor','admin'],id)
);
create policy roles_read_self_or_admin on public.programme_roles for select to authenticated using (
  user_id=(select auth.uid()) or public.has_programme_role(programme_code,array['admin'],track_id)
);
create policy settings_read_members on public.programme_settings for select to authenticated using (
  public.has_programme_role(programme_code,array['author','reviewer','chair','editor','admin'])
);
create policy settings_admin_write on public.programme_settings for all to authenticated using (
  public.has_programme_role(programme_code,array['admin'])
) with check (public.has_programme_role(programme_code,array['admin']));

create policy submissions_read_author_staff_assigned on public.submissions for select to authenticated using (public.can_access_submission(id));
create policy submissions_insert_author on public.submissions for insert to authenticated with check (
  public.has_programme_role(programme_code,array['author'])
);
create policy submissions_update_author_or_staff on public.submissions for update to authenticated using (
  exists (select 1 from public.submission_authors a where a.submission_id=id and a.user_id=(select auth.uid()))
  or public.has_programme_role(programme_code,array['chair','editor','admin'],track_id)
) with check (
  exists (select 1 from public.submission_authors a where a.submission_id=id and a.user_id=(select auth.uid()))
  or public.has_programme_role(programme_code,array['chair','editor','admin'],track_id)
);

create policy authors_read_author_or_staff on public.submission_authors for select to authenticated using (
  user_id=(select auth.uid()) or exists (
    select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id)
  )
);
-- Authorship rows are written through a server-validated submission workflow.
create policy authors_update_owner_or_staff on public.submission_authors for update to authenticated using (
  user_id=(select auth.uid()) or exists (select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
) with check (user_id=(select auth.uid()) or exists (select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id)));

create policy assignment_read_participant on public.reviewer_assignments for select to authenticated using (
  reviewer_id=(select auth.uid()) or exists (select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
);
create policy assignment_staff_manage on public.reviewer_assignments for all to authenticated using (
  exists (select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
) with check (
  exists (select 1 from public.submissions s where s.id=submission_id
    and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
);
-- Reviewer responses are written through a server-validated transition function.

create policy files_read_authorized on public.submission_files for select to authenticated using (public.can_access_submission(submission_id));
create policy files_insert_author_or_staff on public.submission_files for insert to authenticated with check (
  uploaded_by=(select auth.uid()) and (
    exists (select 1 from public.submission_authors a where a.submission_id=submission_files.submission_id and a.user_id=(select auth.uid()))
    or exists (select 1 from public.submissions s where s.id=submission_id
      and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
  )
);

create policy reviews_read_own_or_author_after_decision_or_staff on public.reviews for select to authenticated using (
  exists (select 1 from public.reviewer_assignments ra where ra.id=assignment_id and ra.reviewer_id=(select auth.uid()))
  or exists (select 1 from public.reviewer_assignments ra join public.submissions s on s.id=ra.submission_id
    where ra.id=assignment_id and s.final_decision is not null
      and exists (select 1 from public.submission_authors a where a.submission_id=s.id and a.user_id=(select auth.uid())))
  or exists (select 1 from public.reviewer_assignments ra join public.submissions s on s.id=ra.submission_id
    where ra.id=assignment_id and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
);
-- Review submission and amendment are written through a server-validated workflow.
create policy chair_notes_read_staff on public.review_chair_notes for select to authenticated using (
  exists (select 1 from public.reviews r join public.reviewer_assignments ra on ra.id=r.assignment_id
    join public.submissions s on s.id=ra.submission_id
    where r.id=review_id and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
);
create policy chair_notes_staff_manage on public.review_chair_notes for all to authenticated using (
  exists (select 1 from public.reviews r join public.reviewer_assignments ra on ra.id=r.assignment_id
    join public.submissions s on s.id=ra.submission_id
    where r.id=review_id and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
) with check (
  updated_by=(select auth.uid()) and exists (select 1 from public.reviews r join public.reviewer_assignments ra on ra.id=r.assignment_id
    join public.submissions s on s.id=ra.submission_id
    where r.id=review_id and public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id))
);

create policy decisions_read_participants on public.decisions for select to authenticated using (
  exists (select 1 from public.submissions s where s.id=submission_id and (
    exists (select 1 from public.submission_authors a where a.submission_id=s.id and a.user_id=(select auth.uid()))
    or public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id)
  ))
);
-- Decisions are written through a server-validated workflow with a required recommendation check.
create policy audit_read_admin on public.audit_events for select to authenticated using (
  programme_code is not null and public.has_programme_role(programme_code,array['admin'])
);
create policy notifications_read_admin on public.notification_outbox for select to authenticated using (
  public.has_programme_role(programme_code,array['admin'])
);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('manuscripts','manuscripts',false,26214400,array[
  'application/pdf','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

create policy manuscript_objects_read_authorized on storage.objects for select to authenticated using (
  bucket_id='manuscripts' and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and public.can_access_submission(((storage.foldername(name))[1])::uuid)
);
create policy manuscript_objects_insert_authenticated on storage.objects for insert to authenticated with check (
  bucket_id='manuscripts' and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and exists (select 1 from public.submissions s where s.id=((storage.foldername(name))[1])::uuid
    and (
      exists (select 1 from public.submission_authors a where a.submission_id=s.id and a.user_id=(select auth.uid()))
      or public.has_programme_role(s.programme_code,array['chair','editor','admin'],s.track_id)
    ))
);

-- No delete policy is intentional: revisions are retained for record keeping.
-- No direct write grants are issued here. Add narrowly scoped database functions
-- for submit, invitation response, review, recommendation and decision workflows.
