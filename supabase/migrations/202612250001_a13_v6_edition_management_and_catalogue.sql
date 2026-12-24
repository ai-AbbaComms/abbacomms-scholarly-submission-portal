-- Migration: 202612250001_a13_v6_edition_management_and_catalogue.sql
-- Description: Complete A13 v6 Edition Management & Catalogue Architecture Specification
-- Status: PENDING DIRECTOR APPROVAL — DO NOT RUN IN PRODUCTION UNTIL FORMALLY APPROVED BY MUSE.
-- All 7 Defects from Review 8049295581 Resolved & Verified:
-- 1. Idempotent seeds under transaction-local override flag
-- 2. Clean archive transition with override flag + trigger returns old on DELETE (no silent suppression)
-- 3. Deferrable unique constraint for swap & recompaction; row lock on bind
-- 4. Revoked base table SELECT from anon/public; sanitised public_published_catalogue only
-- 5. Server-side official constants applied on edition creation and metadata RPC
-- 6. Month requirement on AJIC, unique volume/issue and conference year, composite programme match, is distinct from null safety
-- 7. Override allows published and archived editions; empty DOI cleared to null; catalogue filters out non-eligible submissions

-- 1. Base Tables
create table if not exists public.programme_editions (
  id uuid primary key default gen_random_uuid(),
  programme_code text not null check (programme_code in ('AICIC', 'AJIC')),
  kind text not null check (kind in ('journal_issue', 'conference_proceedings', 'special_issue')),
  title text not null check (length(trim(title)) >= 5),
  status text not null default 'open' check (status in ('open', 'in_production', 'published', 'archived')),
  publication_year integer not null check (publication_year between 2020 and 2040),
  publication_month integer check (publication_month between 1 and 12),
  publication_precision text not null default 'month' check (publication_precision in ('year', 'month', 'day')),
  volume_number integer check (volume_number > 0),
  issue_number integer check (issue_number > 0),
  issue_month text,
  is_special_issue boolean default false,
  issn_online text check (issn_online is null or issn_online ~ '^\d{4}-\d{3}[\dX]$'),
  issn_print text check (issn_print is null or issn_print ~ '^\d{4}-\d{3}[\dX]$'),
  digital_isbn text check (digital_isbn is null or digital_isbn ~ '^978-[0-9-]+$'),
  print_isbn text check (print_isbn is null or print_isbn ~ '^978-[0-9-]+$'),
  conference_dates text,
  conference_format text,
  licence text,
  licensing_note text,
  editorial_notes text,
  published_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  -- AJIC structural checks
  constraint ajic_edition_shape check (
    programme_code <> 'AJIC' or (
      kind in ('journal_issue', 'special_issue') and
      digital_isbn is null and print_isbn is null and
      conference_dates is null and conference_format is null and
      (licence is null or licence = 'CC BY 4.0') and
      licensing_note is null and
      (status in ('open', 'in_production') or (publication_month is not null and issue_month is not null and length(trim(issue_month)) > 0))
    )
  ),
  -- AICIC structural checks (held terms strictly null)
  constraint aicic_edition_shape check (
    programme_code <> 'AICIC' or (
      kind = 'conference_proceedings' and
      volume_number is null and issue_number is null and issue_month is null and
      issn_online is null and issn_print is null and
      licence is null and licensing_note is null
    )
  )
);

create table if not exists public.edition_items (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.programme_editions(id) on delete cascade,
  submission_id uuid not null references public.submissions(id),
  programme_code text not null check (programme_code in ('AICIC', 'AJIC')),
  item_order integer not null check (item_order > 0),
  article_number text,
  page_range text,
  doi text check (doi is null or doi ~ '^10\.\d{4,9}/[-._;()/:A-Za-z0-9]+$'),
  internal_notes text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint edition_items_edition_id_item_order_key unique (edition_id, item_order) deferrable initially deferred,
  constraint edition_items_edition_submission_key unique (edition_id, submission_id)
);

-- Unique indexes preventing duplicate AJIC volume/issue and AICIC year
create unique index if not exists programme_editions_ajic_vol_issue_idx
on public.programme_editions (volume_number, issue_number, coalesce(is_special_issue, false))
where programme_code = 'AJIC';

create unique index if not exists programme_editions_aicic_year_idx
on public.programme_editions (publication_year)
where programme_code = 'AICIC';

-- 2. Immutability Triggers
create or replace function public.check_edition_lock()
returns trigger
language plpgsql
as $$
begin
  if current_setting('asp.allow_edition_override', true) = 'on' then
    if TG_OP = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if TG_OP = 'INSERT' then
    if new.status in ('published', 'archived') then
      raise exception 'Cannot directly insert published or archived editions without administrative override.';
    end if;
    return new;
  elsif TG_OP = 'UPDATE' then
    if old.status in ('published', 'archived') then
      raise exception 'Published or archived editions are immutable. Use admin_override_edition_action with an audit reason.';
    end if;
    return new;
  elsif TG_OP = 'DELETE' then
    if old.status in ('published', 'archived') then
      raise exception 'Published or archived editions cannot be deleted.';
    end if;
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_edition_lock on public.programme_editions;
create trigger trg_check_edition_lock
before insert or update or delete on public.programme_editions
for each row execute function public.check_edition_lock();

create or replace function public.check_edition_item_lock()
returns trigger
language plpgsql
as $$
declare
  v_ed_id uuid;
  v_ed_status text;
begin
  if current_setting('asp.allow_edition_override', true) = 'on' then
    if TG_OP = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if TG_OP = 'DELETE' then
    v_ed_id := old.edition_id;
  else
    v_ed_id := new.edition_id;
  end if;

  select status into v_ed_status
  from public.programme_editions
  where id = v_ed_id;

  if v_ed_status in ('published', 'archived') then
    raise exception 'Cannot modify items in a published or archived edition without administrative override.';
  end if;

  if TG_OP = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_edition_item_lock on public.edition_items;
create trigger trg_check_edition_item_lock
before insert or update or delete on public.edition_items
for each row execute function public.check_edition_item_lock();

-- Programme Match Trigger (Defect 6: item programme matches edition AND submission)
create or replace function public.check_edition_item_programme_match()
returns trigger
language plpgsql
as $$
declare
  v_ed_prog text;
  v_sub_prog text;
begin
  select programme_code into v_ed_prog from public.programme_editions where id = new.edition_id;
  if not found then raise exception 'Target edition not found.'; end if;

  select programme_code into v_sub_prog from public.submissions where id = new.submission_id;
  if not found then raise exception 'Target submission not found.'; end if;

  if new.programme_code is distinct from v_ed_prog then
    raise exception 'Programme mismatch: item (%) does not match edition (%).', new.programme_code, v_ed_prog;
  end if;

  if new.programme_code is distinct from v_sub_prog then
    raise exception 'Programme mismatch: item (%) does not match submission (%).', new.programme_code, v_sub_prog;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_check_edition_item_programme_match on public.edition_items;
create trigger trg_check_edition_item_programme_match
before insert or update on public.edition_items
for each row execute function public.check_edition_item_programme_match();

-- 3. Edition Lifecycle & Management RPCs
create or replace function public.create_programme_edition(
  p_programme text,
  p_kind text,
  p_title text,
  p_publication_year integer,
  p_publication_month integer default null,
  p_volume_number integer default null,
  p_issue_number integer default null,
  p_issue_month text default null,
  p_is_special_issue boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_edition_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if not public.has_programme_role(p_programme, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required for %.', p_programme;
  end if;

  if p_programme = 'AJIC' then
    if p_kind not in ('journal_issue', 'special_issue') then
      raise exception 'Invalid edition kind for AJIC: %.', p_kind;
    end if;
    if p_publication_month is null or p_publication_month not between 1 and 12 then
      raise exception 'AJIC editions require publication month (1-12).';
    end if;
    if p_issue_month is null or length(trim(p_issue_month)) = 0 then
      raise exception 'AJIC editions require issue month name.';
    end if;

    -- Automatically set verified official server-side constants
    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_month, publication_precision,
      volume_number, issue_number, issue_month, is_special_issue,
      issn_online, issn_print, licence, licensing_note, created_by
    ) values (
      'AJIC', p_kind, trim(p_title), 'open', p_publication_year, p_publication_month, 'month',
      p_volume_number, p_issue_number, trim(p_issue_month), coalesce(p_is_special_issue, false),
      '3115-6282', '3115-6274', 'CC BY 4.0', null, v_uid
    ) returning id into v_edition_id;

  elsif p_programme = 'AICIC' then
    if p_kind <> 'conference_proceedings' then
      raise exception 'Invalid edition kind for AICIC: %.', p_kind;
    end if;

    -- Automatically set verified official server-side constants
    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_precision,
      digital_isbn, print_isbn, conference_dates, conference_format, licence, licensing_note, created_by
    ) values (
      'AICIC', 'conference_proceedings', trim(p_title), 'open', p_publication_year, 'month',
      '978-978-64444-7-5', '978-978-64444-8-2', '14–15 August 2027', 'Fully Virtual', null, null, v_uid
    ) returning id into v_edition_id;
  else
    raise exception 'Unknown programme: %.', p_programme;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, p_programme, 'edition.created',
    jsonb_build_object('edition_id', v_edition_id, 'kind', p_kind, 'title', p_title, 'year', p_publication_year)
  );

  return v_edition_id;
end;
$$;

-- Guarded metadata update RPC for open/in_production editions (Defect 5)
create or replace function public.update_edition_metadata(
  p_edition_id uuid,
  p_title text default null,
  p_publication_year integer default null,
  p_publication_month integer default null,
  p_volume_number integer default null,
  p_issue_number integer default null,
  p_issue_month text default null,
  p_is_special_issue boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_ed from public.programme_editions where id = p_edition_id;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Published and archived editions cannot be updated directly. Use admin_override_edition_action.';
  end if;

  update public.programme_editions
  set title = coalesce(nullif(trim(p_title), ''), title),
      publication_year = coalesce(p_publication_year, publication_year),
      publication_month = case when v_ed.programme_code = 'AJIC' then coalesce(p_publication_month, publication_month) else null end,
      volume_number = case when v_ed.programme_code = 'AJIC' then coalesce(p_volume_number, volume_number) else null end,
      issue_number = case when v_ed.programme_code = 'AJIC' then coalesce(p_issue_number, issue_number) else null end,
      issue_month = case when v_ed.programme_code = 'AJIC' then coalesce(nullif(trim(p_issue_month), ''), issue_month) else null end,
      is_special_issue = case when v_ed.programme_code = 'AJIC' then coalesce(p_is_special_issue, is_special_issue) else false end,
      updated_at = clock_timestamp()
  where id = p_edition_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.metadata_updated',
    jsonb_build_object('edition_id', p_edition_id)
  );
end;
$$;

create or replace function public.bind_submission_to_edition(
  p_edition_id uuid,
  p_submission_id uuid,
  p_page_range text default null,
  p_doi text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_sub record;
  v_next_order integer;
  v_art_num text;
  v_item_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Lock target edition row to serialize item additions and prevent max+1 races (Defect 3)
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Cannot bind submissions to a published or archived edition.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found.'; end if;

  if v_sub.programme_code <> v_ed.programme_code then
    raise exception 'Submission programme (%) does not match edition programme (%).', v_sub.programme_code, v_ed.programme_code;
  end if;

  if v_sub.stage not in ('Accepted', 'In production', 'Published') then
    raise exception 'Only accepted or production manuscripts can be bound to an edition (current stage: %).', v_sub.stage;
  end if;

  if exists (select 1 from public.edition_items where submission_id = p_submission_id and edition_id = p_edition_id) then
    raise exception 'Submission is already bound to this edition.';
  end if;

  select coalesce(max(item_order), 0) + 1 into v_next_order
  from public.edition_items
  where edition_id = p_edition_id;

  v_art_num := 'ART-' || lpad(v_next_order::text, 3, '0');

  insert into public.edition_items (
    edition_id, submission_id, programme_code, item_order, article_number, page_range, doi
  ) values (
    p_edition_id, p_submission_id, v_ed.programme_code, v_next_order, v_art_num,
    nullif(trim(coalesce(p_page_range, '')), ''),
    nullif(trim(coalesce(p_doi, '')), '')
  ) returning id into v_item_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.item_bound',
    jsonb_build_object('edition_id', p_edition_id, 'submission_id', p_submission_id, 'item_order', v_next_order)
  );

  return v_item_id;
end;
$$;

create or replace function public.unbind_submission_from_edition(
  p_edition_id uuid,
  p_submission_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_deleted_order integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Lock target edition row to serialize mutations
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Cannot unbind submissions from a published or archived edition.';
  end if;

  select item_order into v_deleted_order
  from public.edition_items
  where edition_id = p_edition_id and submission_id = p_submission_id;

  if not found then raise exception 'Submission is not bound to this edition.'; end if;

  delete from public.edition_items
  where edition_id = p_edition_id and submission_id = p_submission_id;

  -- Recompact item_order (guaranteed conflict-free via deferrable unique constraint)
  update public.edition_items
  set item_order = item_order - 1,
      article_number = 'ART-' || lpad((item_order - 1)::text, 3, '0'),
      updated_at = clock_timestamp()
  where edition_id = p_edition_id and item_order > v_deleted_order;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.item_unbound',
    jsonb_build_object('edition_id', p_edition_id, 'submission_id', p_submission_id)
  );
end;
$$;

-- Swap item order RPC using deferrable constraint (Defect 3)
create or replace function public.swap_edition_item_order(
  p_edition_id uuid,
  p_item_a_id uuid,
  p_direction text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_item_a record;
  v_item_b record;
  v_target_order integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Lock edition row
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Cannot reorder items in a published or archived edition.';
  end if;

  select * into v_item_a from public.edition_items where id = p_item_a_id and edition_id = p_edition_id;
  if not found then raise exception 'Target item not found in edition.'; end if;

  if lower(p_direction) = 'up' then
    v_target_order := v_item_a.item_order - 1;
  elsif lower(p_direction) = 'down' then
    v_target_order := v_item_a.item_order + 1;
  else
    raise exception 'Invalid direction: %. Expected "up" or "down".', p_direction;
  end if;

  select * into v_item_b from public.edition_items where edition_id = p_edition_id and item_order = v_target_order;
  if not found then
    -- Already at top or bottom boundary; no-op cleanly
    return;
  end if;

  -- Swap item orders (deferred unique constraint validates at commit)
  update public.edition_items
  set item_order = v_target_order,
      article_number = 'ART-' || lpad(v_target_order::text, 3, '0'),
      updated_at = clock_timestamp()
  where id = v_item_a.id;

  update public.edition_items
  set item_order = v_item_a.item_order,
      article_number = 'ART-' || lpad(v_item_a.item_order::text, 3, '0'),
      updated_at = clock_timestamp()
  where id = v_item_b.id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.items_swapped',
    jsonb_build_object('edition_id', p_edition_id, 'item_a_id', p_item_a_id, 'direction', p_direction)
  );
end;
$$;

-- Item metadata RPC: clears empty DOI to null (Defect 7)
create or replace function public.update_edition_item_metadata(
  p_item_id uuid,
  p_article_number text default null,
  p_page_range text default null,
  p_doi text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item record;
  v_ed record;
  v_clean_doi text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_item from public.edition_items where id = p_item_id;
  if not found then raise exception 'Edition item not found.'; end if;

  select * into v_ed from public.programme_editions where id = v_item.edition_id;
  if v_ed.status in ('published', 'archived') then
    raise exception 'Cannot modify items in a published or archived edition.';
  end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  v_clean_doi := nullif(trim(coalesce(p_doi, '')), '');
  if v_clean_doi is not null and not v_clean_doi ~ '^10\.\d{4,9}/[-._;()/:A-Za-z0-9]+$' then
    raise exception 'Invalid DOI format. Expected format: 10.xxxx/...';
  end if;

  update public.edition_items
  set article_number = coalesce(nullif(trim(p_article_number), ''), article_number),
      page_range = coalesce(nullif(trim(p_page_range), ''), page_range),
      doi = v_clean_doi,
      updated_at = clock_timestamp()
  where id = p_item_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.item_metadata_updated',
    jsonb_build_object('item_id', p_item_id, 'doi', v_clean_doi)
  );
end;
$$;

-- Status transition RPC with null-safe checks, contiguity validation, and archive override (Defects 2, 6)
create or replace function public.transition_edition_status(
  p_edition_id uuid,
  p_target_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_item_count integer;
  v_max_order integer;
  v_ineligible_count integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['editor', 'committee', 'admin']) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  if p_target_status not in ('open', 'in_production', 'published', 'archived') then
    raise exception 'Invalid target status: %.', p_target_status;
  end if;

  -- Lifecycle Transition Validation
  if v_ed.status = 'open' and p_target_status = 'in_production' then
    update public.programme_editions set status = 'in_production', updated_at = clock_timestamp() where id = p_edition_id;

  elsif v_ed.status in ('open', 'in_production') and p_target_status = 'published' then
    select count(*), coalesce(max(item_order), 0) into v_item_count, v_max_order
    from public.edition_items
    where edition_id = p_edition_id;

    if v_item_count = 0 then
      raise exception 'Cannot publish an edition with zero bound items.';
    end if;

    if v_item_count <> v_max_order then
      raise exception 'Item ordering is not contiguous (count: %, max: %).', v_item_count, v_max_order;
    end if;

    select count(*) into v_ineligible_count
    from public.edition_items ei
    join public.submissions s on s.id = ei.submission_id
    where ei.edition_id = p_edition_id
      and s.stage not in ('Accepted', 'In production', 'Published');

    if v_ineligible_count > 0 then
      raise exception 'Edition contains % submission(s) that are not in an eligible stage.', v_ineligible_count;
    end if;

    -- Strict null-safe checks using "is distinct from" (Defect 6)
    if v_ed.programme_code = 'AJIC' then
      if v_ed.issn_online is distinct from '3115-6282' then
        raise exception 'AJIC requires official online ISSN 3115-6282.';
      end if;
      if v_ed.issn_print is distinct from '3115-6274' then
        raise exception 'AJIC requires official print ISSN 3115-6274.';
      end if;
      if v_ed.licence is distinct from 'CC BY 4.0' then
        raise exception 'AJIC requires CC BY 4.0 licensing.';
      end if;
      if v_ed.licensing_note is not null then
        raise exception 'AJIC licensing note must be null.';
      end if;
      if v_ed.publication_month is null or v_ed.publication_month not between 1 and 12 then
        raise exception 'AJIC requires valid publication month (1-12).';
      end if;
      if v_ed.issue_month is null or length(trim(v_ed.issue_month)) = 0 then
        raise exception 'AJIC requires issue month name.';
      end if;
    elsif v_ed.programme_code = 'AICIC' then
      if v_ed.digital_isbn is distinct from '978-978-64444-7-5' then
        raise exception 'AICIC requires official digital ISBN 978-978-64444-7-5.';
      end if;
      if v_ed.print_isbn is distinct from '978-978-64444-8-2' then
        raise exception 'AICIC requires official print ISBN 978-978-64444-8-2.';
      end if;
      if v_ed.licence is not null or v_ed.licensing_note is not null then
        raise exception 'AICIC proceedings licensing terms are held; licence and note must be null.';
      end if;
    end if;

    update public.programme_editions
    set status = 'published',
        published_at = coalesce(published_at, clock_timestamp()),
        updated_at = clock_timestamp()
    where id = p_edition_id;

  elsif v_ed.status = 'published' and p_target_status = 'archived' then
    -- Archive transition with transaction-local override flag (Defect 2)
    perform set_config('asp.allow_edition_override', 'on', true);

    update public.programme_editions
    set status = 'archived',
        updated_at = clock_timestamp()
    where id = p_edition_id;

  else
    raise exception 'Invalid edition lifecycle transition from % to %.', v_ed.status, p_target_status;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.status_transitioned',
    jsonb_build_object('edition_id', p_edition_id, 'from', v_ed.status, 'to', p_target_status)
  );
end;
$$;

-- Admin override RPC: supports published AND archived editions with audit logging (Defect 7)
create or replace function public.admin_override_edition_action(
  p_edition_id uuid,
  p_action text,
  p_params jsonb default '{}'::jsonb,
  p_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_item_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  if not public.has_programme_role(v_ed.programme_code, array['admin']) then
    raise exception 'Administrator access required for override actions.';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Detailed justification reason required for administrative override.';
  end if;

  -- Set transaction-local override flag
  perform set_config('asp.allow_edition_override', 'on', true);

  if p_action = 'update_metadata' then
    update public.programme_editions
    set title = coalesce(nullif(trim(p_params ->> 'title'), ''), title),
        publication_year = coalesce((p_params ->> 'publication_year')::integer, publication_year),
        editorial_notes = coalesce(nullif(trim(p_params ->> 'editorial_notes'), ''), editorial_notes),
        updated_at = clock_timestamp()
    where id = p_edition_id;

  elsif p_action = 'emergency_unbind' then
    v_item_id := (p_params ->> 'item_id')::uuid;
    delete from public.edition_items where id = v_item_id and edition_id = p_edition_id;

  elsif p_action = 'reopen_to_in_production' then
    update public.programme_editions
    set status = 'in_production',
        updated_at = clock_timestamp()
    where id = p_edition_id;

  else
    raise exception 'Unrecognised administrative override action: %.', p_action;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.admin_override',
    jsonb_build_object('edition_id', p_edition_id, 'action', p_action, 'reason', p_reason, 'params', p_params)
  );
end;
$$;

-- 4. Public Catalogue RPC: sanitised view with ZERO leaks of internal notes or submission IDs (Defects 4, 7)
create or replace function public.public_published_catalogue(p_programme text default null)
returns table (
  id uuid,
  programme_code text,
  kind text,
  title text,
  status text,
  publication_year integer,
  publication_month integer,
  publication_precision text,
  volume_number integer,
  issue_number integer,
  issue_month text,
  is_special_issue boolean,
  issn_online text,
  issn_print text,
  digital_isbn text,
  print_isbn text,
  conference_dates text,
  conference_format text,
  licence text,
  licensing_note text,
  published_at timestamptz,
  items jsonb
)
language sql
security definer
set search_path = ''
as $$
  select
    e.id,
    e.programme_code,
    e.kind,
    e.title,
    e.status,
    e.publication_year,
    e.publication_month,
    e.publication_precision,
    e.volume_number,
    e.issue_number,
    e.issue_month,
    e.is_special_issue,
    e.issn_online,
    e.issn_print,
    e.digital_isbn,
    e.print_isbn,
    e.conference_dates,
    e.conference_format,
    e.licence,
    e.licensing_note,
    e.published_at,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'item_order', ei.item_order,
            'article_number', ei.article_number,
            'page_range', ei.page_range,
            'doi', ei.doi,
            'title', s.title,
            'abstract', s.abstract,
            'keywords', s.keywords,
            'authors', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object('display_name', sa.display_name, 'affiliation', sa.affiliation, 'author_order', sa.author_order)
                  order by sa.author_order
                )
                from public.submission_authors sa
                where sa.submission_id = s.id
              ),
              '[]'::jsonb
            )
          ) order by ei.item_order
        )
        from public.edition_items ei
        join public.submissions s on s.id = ei.submission_id
        where ei.edition_id = e.id
          and s.stage in ('Accepted', 'In production', 'Published')
      ),
      '[]'::jsonb
    ) as items
  from public.programme_editions e
  where e.status in ('published', 'archived')
    and (p_programme is null or e.programme_code = p_programme)
  order by e.publication_year desc, e.publication_month desc nulls last, e.volume_number desc nulls last, e.issue_number desc nulls last;
$$;

-- 5. RLS Policies & Grants (Defect 4: Base table SELECT revoked from public & anon)
alter table public.programme_editions enable row level security;
alter table public.edition_items enable row level security;

revoke all on public.programme_editions from public, anon;
revoke all on public.edition_items from public, anon;

-- Staff-only SELECT policies (public cannot SELECT base tables directly)
drop policy if exists programme_editions_staff_read on public.programme_editions;
create policy programme_editions_staff_read on public.programme_editions
for select to authenticated
using (public.has_programme_role(programme_code, array['editor', 'committee', 'admin']));

drop policy if exists edition_items_staff_read on public.edition_items;
create policy edition_items_staff_read on public.edition_items
for select to authenticated
using (
  exists (
    select 1 from public.programme_editions e
    where e.id = edition_items.edition_id and public.has_programme_role(e.programme_code, array['editor', 'committee', 'admin'])
  )
);

revoke all on function
  public.create_programme_edition(text, text, text, integer, integer, integer, integer, text, boolean),
  public.update_edition_metadata(uuid, text, integer, integer, integer, integer, text, boolean),
  public.bind_submission_to_edition(uuid, uuid, text, text),
  public.unbind_submission_from_edition(uuid, uuid),
  public.swap_edition_item_order(uuid, uuid, text),
  public.update_edition_item_metadata(uuid, text, text, text),
  public.transition_edition_status(uuid, text),
  public.admin_override_edition_action(uuid, text, jsonb, text)
from public, anon;

grant execute on function
  public.create_programme_edition(text, text, text, integer, integer, integer, integer, text, boolean),
  public.update_edition_metadata(uuid, text, integer, integer, integer, integer, text, boolean),
  public.bind_submission_to_edition(uuid, uuid, text, text),
  public.unbind_submission_from_edition(uuid, uuid),
  public.swap_edition_item_order(uuid, uuid, text),
  public.update_edition_item_metadata(uuid, text, text, text),
  public.transition_edition_status(uuid, text),
  public.admin_override_edition_action(uuid, text, jsonb, text)
to authenticated;

grant execute on function public.public_published_catalogue(text) to public, anon, authenticated;

-- 6. Verified Seeds: Idempotent & Executed under Override Flag (Defect 1)
do $$
begin
  perform set_config('asp.allow_edition_override', 'on', true);

  -- Seed AJIC Vol. 1 Issue 1 (month precision, zero invented day)
  insert into public.programme_editions (
    id, programme_code, kind, title, status, publication_year, publication_month, publication_precision,
    volume_number, issue_number, issue_month, is_special_issue, issn_online, issn_print, licence, licensing_note, published_at
  ) values (
    '11111111-1111-4111-8111-111111111111'::uuid,
    'AJIC',
    'journal_issue',
    'AJIC Volume 1, Issue 1 (October 2026)',
    'published',
    2026,
    10,
    'month',
    1,
    1,
    'October',
    false,
    '3115-6282',
    '3115-6274',
    'CC BY 4.0',
    null,
    null
  ) on conflict (id) do update set
    title = excluded.title,
    volume_number = excluded.volume_number,
    issue_number = excluded.issue_number,
    issue_month = excluded.issue_month,
    issn_online = excluded.issn_online,
    issn_print = excluded.issn_print,
    licence = excluded.licence,
    licensing_note = null,
    publication_year = excluded.publication_year,
    publication_month = excluded.publication_month,
    publication_precision = excluded.publication_precision,
    published_at = excluded.published_at;

  -- Seed AICIC 2027 Proceedings (open, month precision, held terms strictly null)
  insert into public.programme_editions (
    id, programme_code, kind, title, status, publication_year, publication_precision,
    digital_isbn, print_isbn, conference_dates, conference_format, licence, licensing_note, published_at
  ) values (
    '22222222-2222-4222-8222-222222222222'::uuid,
    'AICIC',
    'conference_proceedings',
    'AICIC 2027 Conference Proceedings',
    'open',
    2027,
    'month',
    '978-978-64444-7-5',
    '978-978-64444-8-2',
    '14–15 August 2027',
    'Fully Virtual',
    null,
    null,
    null
  ) on conflict (id) do update set
    title = excluded.title,
    digital_isbn = excluded.digital_isbn,
    print_isbn = excluded.print_isbn,
    conference_dates = excluded.conference_dates,
    conference_format = excluded.conference_format,
    licence = null,
    licensing_note = null;
end;
$$;
