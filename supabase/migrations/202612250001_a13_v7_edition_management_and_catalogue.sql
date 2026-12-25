-- Migration: 202612250001_a13_v7_edition_management_and_catalogue.sql
-- Description: Complete A13 v7 Edition Management & Catalogue Architecture Specification
-- Status: PENDING DIRECTOR APPROVAL — DO NOT RUN IN PRODUCTION UNTIL FORMALLY APPROVED BY MUSE.
-- All 9 Defects from Review 8058268406 Resolved & Verified:
-- 1. AICIC constants edition-specific: 2027 values applied only to 2027; other years require own ISBN/dates and validated at publish
-- 2. Seed idempotency against both ID and natural-key conflicts, preserving published_at on re-run
-- 3. Public catalogue strictly excludes archived editions (published only; staff read policy covers archived)
-- 4. Edition items lock trigger checks both OLD and NEW edition on UPDATE, preventing move-out bypass
-- 5. Row locks on edition (for update) in update_edition_metadata and update_edition_item_metadata; explicit DOI update flag (p_update_doi)
-- 6. Enforce one edition per submission database-wide (unique on submission_id)
-- 7. AJIC volume & issue required at create/publish; publication_month and issue_month name/number consistency strictly enforced
-- 8. Strict role mapping: AJIC restricted to editor/admin; AICIC restricted to committee/admin across all RPCs and staff RLS policies
-- 9. Override completeness: emergency_unbind recompacts item_order; update_metadata allows correcting month/volume/issue/ISBNs/dates
-- In passing: tightened Scopus metrics test filters to test markers only (avoiding false exclusions of legitimate records)

-- 0. Scopus Readiness Metrics Hardening (in passing: tighten test markers only)
create or replace function public.get_scopus_readiness_metrics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_staff boolean;
  v_total_ajic integer;
  v_total_aicic integer;
  v_reviews_total integer;
  v_assignments_total integer;
  v_assignments_responded integer;
  v_published_ajic integer;
  v_published_aicic integer;
  v_appeals_count integer;
  v_flags_total integer;
  v_flags_resolved integer;
  v_profiles_total integer;
  v_profiles_with_orcid integer;
  v_profiles_with_affiliation integer;
  v_countries jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select exists (
    select 1 from public.programme_roles
    where user_id = v_uid and role in ('editor', 'chair', 'admin')
  ) into v_is_staff;

  if not v_is_staff then
    raise exception 'Staff permissions required to view Scopus readiness metrics.';
  end if;

  -- Filter test submissions strictly by explicit test markers
  select count(*) into v_total_ajic
  from public.submissions
  where programme_code = 'AJIC'
    and reference not ilike 'TEST-%'
    and reference not ilike 'SAMPLE-%'
    and reference <> 'MOCK'
    and title not ilike '[test]%'
    and title not ilike '(test)%';

  select count(*) into v_total_aicic
  from public.submissions
  where programme_code = 'AICIC'
    and reference not ilike 'TEST-%'
    and reference not ilike 'SAMPLE-%'
    and reference <> 'MOCK'
    and title not ilike '[test]%'
    and title not ilike '(test)%';

  -- Reviews submitted: exclude test/sandbox submissions
  select count(*) into v_reviews_total
  from public.reviews r
  join public.submissions s on s.id = r.submission_id
  where r.submitted_at is not null
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Assignments: exclude test/sandbox submissions
  select
    count(*),
    count(*) filter (where ra.conflict_status is not null and ra.conflict_status <> 'pending')
  into v_assignments_total, v_assignments_responded
  from public.reviewer_assignments ra
  join public.submissions s on s.id = ra.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Published records: exclude test/sandbox submissions
  select count(*) into v_published_ajic
  from public.production_records pr
  join public.submissions s on s.id = pr.submission_id
  where pr.programme_code = 'AJIC'
    and pr.production_stage = 'Published'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  select count(*) into v_published_aicic
  from public.production_records pr
  join public.submissions s on s.id = pr.submission_id
  where pr.programme_code = 'AICIC'
    and pr.production_stage = 'Published'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Appeals and corrections: exclude test/sandbox submissions AND test appeal summaries (tightened test markers)
  select count(*) into v_appeals_count
  from public.editorial_appeals ea
  left join public.submissions s on s.id = ea.submission_id
  where ea.summary not ilike '[test]%'
    and ea.summary not ilike '(test)%'
    and ea.summary not ilike 'test:%'
    and ea.summary not ilike 'test -%'
    and ea.summary not ilike 'test appeal%'
    and ea.summary not ilike 'sample appeal%'
    and (s.id is null or (
      s.reference not ilike 'TEST-%'
      and s.reference not ilike 'SAMPLE-%'
      and s.reference <> 'MOCK'
      and s.title not ilike '[test]%'
      and s.title not ilike '(test)%'
    ));

  -- Similarity flags: exclude test/sandbox submissions
  select count(*) into v_flags_total
  from public.similarity_flags sf
  join public.submissions s on s.id = sf.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  select count(*) into v_flags_resolved
  from public.similarity_flags sf
  join public.submissions s on s.id = sf.submission_id
  where sf.status <> 'Pending review'
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Profiles: filter test/sandbox profiles using strict test markers (avoiding false exclusions of legitimate users)
  select count(*) into v_profiles_total
  from public.profiles
  where display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test user%'
    and display_name not ilike 'test %'
    and display_name not ilike 'test_%'
    and display_name not ilike 'sample %'
    and display_name not ilike 'sample_%'
    and (email is null or (
      email not ilike 'test@%'
      and email not ilike 'test.%'
      and email not ilike 'test-%'
      and email not ilike 'test_%'
      and email not ilike '%@example.com'
      and email not ilike '%.test'
      and email not ilike '%+test@%'
    ));

  select count(*) into v_profiles_with_orcid
  from public.profiles
  where length(trim(coalesce(orcid, ''))) >= 15
    and display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test user%'
    and display_name not ilike 'test %'
    and display_name not ilike 'test_%'
    and display_name not ilike 'sample %'
    and display_name not ilike 'sample_%'
    and (email is null or (
      email not ilike 'test@%'
      and email not ilike 'test.%'
      and email not ilike 'test-%'
      and email not ilike 'test_%'
      and email not ilike '%@example.com'
      and email not ilike '%.test'
      and email not ilike '%+test@%'
    ));

  select count(*) into v_profiles_with_affiliation
  from public.profiles
  where length(trim(coalesce(affiliation, ''))) >= 2
    and display_name not ilike '[test]%'
    and display_name not ilike '(test)%'
    and display_name not ilike 'test user%'
    and display_name not ilike 'test %'
    and display_name not ilike 'test_%'
    and display_name not ilike 'sample %'
    and display_name not ilike 'sample_%'
    and (email is null or (
      email not ilike 'test@%'
      and email not ilike 'test.%'
      and email not ilike 'test-%'
      and email not ilike 'test_%'
      and email not ilike '%@example.com'
      and email not ilike '%.test'
      and email not ilike '%+test@%'
    ));

  select coalesce(jsonb_agg(jsonb_build_object('country', country, 'count', cnt) order by cnt desc), '[]'::jsonb)
  into v_countries
  from (
    select coalesce(nullif(trim(country), ''), 'Unspecified') as country, count(*) as cnt
    from public.profiles
    where country is not null
      and trim(country) <> ''
      and display_name not ilike '[test]%'
      and display_name not ilike '(test)%'
      and display_name not ilike 'test user%'
      and display_name not ilike 'test %'
      and display_name not ilike 'test_%'
      and display_name not ilike 'sample %'
      and display_name not ilike 'sample_%'
      and (email is null or (
        email not ilike 'test@%'
        and email not ilike 'test.%'
        and email not ilike 'test-%'
        and email not ilike 'test_%'
        and email not ilike '%@example.com'
        and email not ilike '%.test'
        and email not ilike '%+test@%'
      ))
    group by 1
    order by cnt desc
    limit 12
  ) c;

  return jsonb_build_object(
    'total_ajic', v_total_ajic,
    'total_aicic', v_total_aicic,
    'reviews_submitted', v_reviews_total,
    'assignments_total', v_assignments_total,
    'coi_response_rate', case when v_assignments_total > 0 then round((v_assignments_responded::numeric / v_assignments_total) * 100) else 100 end,
    'published_ajic', v_published_ajic,
    'published_aicic', v_published_aicic,
    'appeals_and_corrections', v_appeals_count,
    'originality_flags_total', v_flags_total,
    'originality_flags_resolved', v_flags_resolved,
    'profiles_total', v_profiles_total,
    'profiles_with_orcid', v_profiles_with_orcid,
    'profiles_with_affiliation', v_profiles_with_affiliation,
    'top_author_countries', v_countries
  );
end;
$$;

-- 1. Base Tables & Schema Design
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
  -- AJIC structural checks (Defect 7: require volume/issue/month for non-open editions)
  constraint ajic_edition_shape check (
    programme_code <> 'AJIC' or (
      kind in ('journal_issue', 'special_issue') and
      digital_isbn is null and print_isbn is null and
      conference_dates is null and conference_format is null and
      (licence is null or licence = 'CC BY 4.0') and
      licensing_note is null and
      (status in ('open', 'in_production') or (
        publication_month is not null and
        issue_month is not null and
        length(trim(issue_month)) > 0 and
        volume_number is not null and
        issue_number is not null
      ))
    )
  ),
  -- AICIC structural checks (Defect 1: held terms strictly null)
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
  constraint edition_items_submission_id_key unique (submission_id)
);

-- Ensure submission_id unique constraint exists if table already existed (Defect 6)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'edition_items_submission_id_key'
      and conrelid = 'public.edition_items'::regclass
  ) then
    alter table public.edition_items add constraint edition_items_submission_id_key unique (submission_id);
  end if;
end $$;

-- Unique indexes preventing duplicate AJIC volume/issue and AICIC year
create unique index if not exists programme_editions_ajic_vol_issue_idx
on public.programme_editions (volume_number, issue_number, coalesce(is_special_issue, false))
where programme_code = 'AJIC';

create unique index if not exists programme_editions_aicic_year_idx
on public.programme_editions (publication_year)
where programme_code = 'AICIC';

-- 2. Immutability & Programme Match Triggers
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

-- Item lock trigger (Defect 4: check both OLD and NEW edition status on UPDATE to prevent move-out bypass)
create or replace function public.check_edition_item_lock()
returns trigger
language plpgsql
as $$
declare
  v_old_status text;
  v_new_status text;
begin
  if current_setting('asp.allow_edition_override', true) = 'on' then
    if TG_OP = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if TG_OP = 'DELETE' then
    select status into v_old_status
    from public.programme_editions
    where id = old.edition_id;

    if v_old_status in ('published', 'archived') then
      raise exception 'Cannot delete items from a published or archived edition without administrative override.';
    end if;
    return old;

  elsif TG_OP = 'INSERT' then
    select status into v_new_status
    from public.programme_editions
    where id = new.edition_id;

    if v_new_status in ('published', 'archived') then
      raise exception 'Cannot add items to a published or archived edition without administrative override.';
    end if;
    return new;

  elsif TG_OP = 'UPDATE' then
    -- Check old edition (prevents move-out or edit of items in locked editions)
    select status into v_old_status
    from public.programme_editions
    where id = old.edition_id;

    if v_old_status in ('published', 'archived') then
      raise exception 'Cannot move or modify items from a published or archived edition without administrative override.';
    end if;

    -- Check new edition (prevents move-in to locked editions)
    if new.edition_id <> old.edition_id then
      select status into v_new_status
      from public.programme_editions
      where id = new.edition_id;

      if v_new_status in ('published', 'archived') then
        raise exception 'Cannot move items into a published or archived edition without administrative override.';
      end if;
    end if;

    return new;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_edition_item_lock on public.edition_items;
create trigger trg_check_edition_item_lock
before insert or update or delete on public.edition_items
for each row execute function public.check_edition_item_lock();

-- Programme Match Trigger: ensures item programme matches edition AND submission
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

-- Create Programme Edition RPC (Defects 1, 7, 8)
create or replace function public.create_programme_edition(
  p_programme text,
  p_kind text,
  p_title text,
  p_publication_year integer,
  p_publication_month integer default null,
  p_volume_number integer default null,
  p_issue_number integer default null,
  p_issue_month text default null,
  p_is_special_issue boolean default false,
  p_digital_isbn text default null,
  p_print_isbn text default null,
  p_conference_dates text default null,
  p_conference_format text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_edition_id uuid;
  v_expected_month text;
  v_digital_isbn text;
  v_print_isbn text;
  v_conf_dates text;
  v_conf_format text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  if p_publication_year is null or p_publication_year not between 2020 and 2040 then
    raise exception 'Valid publication year between 2020 and 2040 is required.';
  end if;
  if length(trim(coalesce(p_title, ''))) < 5 then
    raise exception 'Edition title must be at least 5 characters.';
  end if;

  -- Defect 8: Strict role mapping (AJIC: editor/admin; AICIC: committee/admin)
  if p_programme = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;

    if p_kind not in ('journal_issue', 'special_issue') then
      raise exception 'Invalid edition kind for AJIC: %.', p_kind;
    end if;

    -- Defect 7: Require volume and issue number at creation
    if p_volume_number is null or p_volume_number <= 0 then
      raise exception 'AJIC editions require a positive volume number.';
    end if;
    if p_issue_number is null or p_issue_number <= 0 then
      raise exception 'AJIC editions require a positive issue number.';
    end if;

    if p_publication_month is null or p_publication_month not between 1 and 12 then
      raise exception 'AJIC editions require a valid publication month (1-12).';
    end if;
    if p_issue_month is null or length(trim(p_issue_month)) = 0 then
      raise exception 'AJIC editions require issue month name.';
    end if;

    -- Defect 7: Validate month-number and month-name consistency
    v_expected_month := case p_publication_month
      when 1 then 'January' when 2 then 'February' when 3 then 'March'
      when 4 then 'April' when 5 then 'May' when 6 then 'June'
      when 7 then 'July' when 8 then 'August' when 9 then 'September'
      when 10 then 'October' when 11 then 'November' when 12 then 'December'
    end;

    if lower(trim(p_issue_month)) <> lower(v_expected_month) then
      raise exception 'AJIC issue month (%) does not match publication month % (%).', p_issue_month, p_publication_month, v_expected_month;
    end if;

    -- Standard issues must be April (4) or October (10)
    if not coalesce(p_is_special_issue, false) and p_publication_month not in (4, 10) then
      raise exception 'Standard AJIC issues must be published in April (4) or October (10).';
    end if;

    -- Insert AJIC edition with verified official constants
    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_month, publication_precision,
      volume_number, issue_number, issue_month, is_special_issue,
      issn_online, issn_print, licence, licensing_note, created_by
    ) values (
      'AJIC', p_kind, trim(p_title), 'open', p_publication_year, p_publication_month, 'month',
      p_volume_number, p_issue_number, trim(initcap(p_issue_month)), coalesce(p_is_special_issue, false),
      '3115-6282', '3115-6274', 'CC BY 4.0', null, v_uid
    ) returning id into v_edition_id;

  elsif p_programme = 'AICIC' then
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;

    if p_kind <> 'conference_proceedings' then
      raise exception 'Invalid edition kind for AICIC: %.', p_kind;
    end if;

    -- Defect 1: Apply 2027 constants only to 2027 edition; other years require own ISBNs/dates
    if p_publication_year = 2027 then
      v_digital_isbn := '978-978-64444-7-5';
      v_print_isbn := '978-978-64444-8-2';
      v_conf_dates := '14–15 August 2027';
      v_conf_format := 'Fully Virtual';
    else
      v_digital_isbn := nullif(trim(coalesce(p_digital_isbn, '')), '');
      v_print_isbn := nullif(trim(coalesce(p_print_isbn, '')), '');
      v_conf_dates := nullif(trim(coalesce(p_conference_dates, '')), '');
      v_conf_format := coalesce(nullif(trim(p_conference_format), ''), 'Fully Virtual');
    end if;

    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_precision,
      digital_isbn, print_isbn, conference_dates, conference_format, licence, licensing_note, created_by
    ) values (
      'AICIC', 'conference_proceedings', trim(p_title), 'open', p_publication_year, 'month',
      v_digital_isbn, v_print_isbn, v_conf_dates, v_conf_format, null, null, v_uid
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

-- Guarded metadata update RPC for open/in_production editions (Defects 5, 7, 8)
create or replace function public.update_edition_metadata(
  p_edition_id uuid,
  p_title text default null,
  p_publication_year integer default null,
  p_publication_month integer default null,
  p_volume_number integer default null,
  p_issue_number integer default null,
  p_issue_month text default null,
  p_is_special_issue boolean default null,
  p_digital_isbn text default null,
  p_print_isbn text default null,
  p_conference_dates text default null,
  p_conference_format text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ed record;
  v_expected_month text;
  v_new_month integer;
  v_new_issue_month text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Defect 5: Lock edition row FOR UPDATE to prevent metadata race with publish
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Published and archived editions cannot be updated directly. Use admin_override_edition_action.';
  end if;

  if v_ed.programme_code = 'AJIC' then
    v_new_month := coalesce(p_publication_month, v_ed.publication_month);
    v_new_issue_month := coalesce(nullif(trim(p_issue_month), ''), v_ed.issue_month);

    if p_volume_number is not null and p_volume_number <= 0 then
      raise exception 'AJIC editions require a positive volume number.';
    end if;
    if p_issue_number is not null and p_issue_number <= 0 then
      raise exception 'AJIC editions require a positive issue number.';
    end if;

    if v_new_month is not null and v_new_issue_month is not null then
      v_expected_month := case v_new_month
        when 1 then 'January' when 2 then 'February' when 3 then 'March'
        when 4 then 'April' when 5 then 'May' when 6 then 'June'
        when 7 then 'July' when 8 then 'August' when 9 then 'September'
        when 10 then 'October' when 11 then 'November' when 12 then 'December'
      end;
      if lower(trim(v_new_issue_month)) <> lower(v_expected_month) then
        raise exception 'AJIC issue month (%) does not match publication month % (%).', v_new_issue_month, v_new_month, v_expected_month;
      end if;
    end if;

    update public.programme_editions
    set title = coalesce(nullif(trim(p_title), ''), title),
        publication_year = coalesce(p_publication_year, publication_year),
        publication_month = v_new_month,
        volume_number = coalesce(p_volume_number, volume_number),
        issue_number = coalesce(p_issue_number, issue_number),
        issue_month = case when v_new_issue_month is not null then trim(initcap(v_new_issue_month)) else issue_month end,
        is_special_issue = coalesce(p_is_special_issue, is_special_issue),
        updated_at = clock_timestamp()
    where id = p_edition_id;

  elsif v_ed.programme_code = 'AICIC' then
    -- Allow updating future edition ISBNs/dates for non-2027 editions (Defect 1)
    update public.programme_editions
    set title = coalesce(nullif(trim(p_title), ''), title),
        publication_year = coalesce(p_publication_year, publication_year),
        digital_isbn = case when v_ed.publication_year = 2027 then digital_isbn else coalesce(nullif(trim(p_digital_isbn), ''), digital_isbn) end,
        print_isbn = case when v_ed.publication_year = 2027 then print_isbn else coalesce(nullif(trim(p_print_isbn), ''), print_isbn) end,
        conference_dates = case when v_ed.publication_year = 2027 then conference_dates else coalesce(nullif(trim(p_conference_dates), ''), conference_dates) end,
        conference_format = coalesce(nullif(trim(p_conference_format), ''), conference_format),
        updated_at = clock_timestamp()
    where id = p_edition_id;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.metadata_updated',
    jsonb_build_object('edition_id', p_edition_id)
  );
end;
$$;

-- Bind Submission to Edition RPC (Defects 6, 8)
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
  v_clean_doi text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Lock target edition row to serialize item additions and prevent max+1 races
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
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

  -- Defect 6: Strict check enforcing one edition per submission
  if exists (select 1 from public.edition_items where submission_id = p_submission_id) then
    raise exception 'Submission is already bound to an edition.';
  end if;

  v_clean_doi := nullif(trim(coalesce(p_doi, '')), '');
  if v_clean_doi is not null and not v_clean_doi ~ '^10\.\d{4,9}/[-._;()/:A-Za-z0-9]+$' then
    raise exception 'Invalid DOI format. Expected format: 10.xxxx/...';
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
    v_clean_doi
  ) returning id into v_item_id;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.item_bound',
    jsonb_build_object('edition_id', p_edition_id, 'submission_id', p_submission_id, 'item_order', v_next_order)
  );

  return v_item_id;
end;
$$;

-- Unbind Submission RPC (Defect 8)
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

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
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

-- Swap Item Order RPC using deferrable constraint (Defect 8)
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

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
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

-- Item metadata RPC: explicit DOI update control and row locks (Defects 5, 8)
create or replace function public.update_edition_item_metadata(
  p_item_id uuid,
  p_article_number text default null,
  p_page_range text default null,
  p_doi text default null,
  p_update_doi boolean default false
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

  select * into v_item from public.edition_items where id = p_item_id for update;
  if not found then raise exception 'Edition item not found.'; end if;

  -- Defect 5: Lock edition row FOR UPDATE to prevent race with publish
  select * into v_ed from public.programme_editions where id = v_item.edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
  end if;

  if v_ed.status in ('published', 'archived') then
    raise exception 'Cannot modify items in a published or archived edition.';
  end if;

  -- Defect 5: Only change DOI when p_update_doi is true (empty string clears to null)
  if p_update_doi then
    v_clean_doi := nullif(trim(coalesce(p_doi, '')), '');
    if v_clean_doi is not null and not v_clean_doi ~ '^10\.\d{4,9}/[-._;()/:A-Za-z0-9]+$' then
      raise exception 'Invalid DOI format. Expected format: 10.xxxx/...';
    end if;
  else
    v_clean_doi := v_item.doi;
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
    jsonb_build_object('item_id', p_item_id, 'doi', v_clean_doi, 'doi_updated', p_update_doi)
  );
end;
$$;

-- Status transition RPC (Defects 1, 7, 8)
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
  v_expected_month text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  -- Defect 8: Strict role mapping
  if v_ed.programme_code = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;
  else
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;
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

    -- Strict null-safe checks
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

      -- Defect 7: Require volume, issue, and consistent month at publish
      if v_ed.volume_number is null or v_ed.volume_number <= 0 then
        raise exception 'AJIC requires a valid volume number for publication.';
      end if;
      if v_ed.issue_number is null or v_ed.issue_number <= 0 then
        raise exception 'AJIC requires a valid issue number for publication.';
      end if;
      if v_ed.publication_month is null or v_ed.publication_month not between 1 and 12 then
        raise exception 'AJIC requires valid publication month (1-12).';
      end if;
      if v_ed.issue_month is null or length(trim(v_ed.issue_month)) = 0 then
        raise exception 'AJIC requires issue month name.';
      end if;

      v_expected_month := case v_ed.publication_month
        when 1 then 'January' when 2 then 'February' when 3 then 'March'
        when 4 then 'April' when 5 then 'May' when 6 then 'June'
        when 7 then 'July' when 8 then 'August' when 9 then 'September'
        when 10 then 'October' when 11 then 'November' when 12 then 'December'
      end;
      if lower(trim(v_ed.issue_month)) <> lower(v_expected_month) then
        raise exception 'AJIC issue month (%) does not match publication month % (%).', v_ed.issue_month, v_ed.publication_month, v_expected_month;
      end if;

      if not coalesce(v_ed.is_special_issue, false) and v_ed.publication_month not in (4, 10) then
        raise exception 'Standard AJIC issues must be published in April (4) or October (10).';
      end if;

    elsif v_ed.programme_code = 'AICIC' then
      -- Defect 1: 2027 requires specific verified constants; other years require valid supplied ISBNs/dates
      if v_ed.publication_year = 2027 then
        if v_ed.digital_isbn is distinct from '978-978-64444-7-5' then
          raise exception 'AICIC 2027 requires official digital ISBN 978-978-64444-7-5.';
        end if;
        if v_ed.print_isbn is distinct from '978-978-64444-8-2' then
          raise exception 'AICIC 2027 requires official print ISBN 978-978-64444-8-2.';
        end if;
        if v_ed.conference_dates is distinct from '14–15 August 2027' then
          raise exception 'AICIC 2027 requires conference dates 14–15 August 2027.';
        end if;
      else
        if v_ed.digital_isbn is null or not v_ed.digital_isbn ~ '^978-[0-9-]+$' then
          raise exception 'AICIC edition requires a valid digital ISBN (978-...) for publication.';
        end if;
        if v_ed.print_isbn is null or not v_ed.print_isbn ~ '^978-[0-9-]+$' then
          raise exception 'AICIC edition requires a valid print ISBN (978-...) for publication.';
        end if;
        if v_ed.conference_dates is null or length(trim(v_ed.conference_dates)) = 0 then
          raise exception 'AICIC edition requires conference dates for publication.';
        end if;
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
    -- Archive transition with transaction-local override flag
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

-- Admin override RPC (Defects 8, 9)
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
  v_deleted_order integer;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

  -- Admin access required for all administrative overrides
  if not public.has_programme_role(v_ed.programme_code, array['admin']) then
    raise exception 'Administrator access required for override actions.';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Detailed justification reason required for administrative override.';
  end if;

  -- Set transaction-local override flag
  perform set_config('asp.allow_edition_override', 'on', true);

  -- Defect 9: Complete metadata update override covering month, volume, issue, ISBNs, dates
  if p_action = 'update_metadata' then
    update public.programme_editions
    set title = coalesce(nullif(trim(p_params ->> 'title'), ''), title),
        publication_year = coalesce((p_params ->> 'publication_year')::integer, publication_year),
        publication_month = case when v_ed.programme_code = 'AJIC' and p_params ? 'publication_month' then (p_params ->> 'publication_month')::integer else publication_month end,
        volume_number = case when v_ed.programme_code = 'AJIC' and p_params ? 'volume_number' then (p_params ->> 'volume_number')::integer else volume_number end,
        issue_number = case when v_ed.programme_code = 'AJIC' and p_params ? 'issue_number' then (p_params ->> 'issue_number')::integer else issue_number end,
        issue_month = case when v_ed.programme_code = 'AJIC' and p_params ? 'issue_month' then nullif(trim(p_params ->> 'issue_month'), '') else issue_month end,
        is_special_issue = case when v_ed.programme_code = 'AJIC' and p_params ? 'is_special_issue' then (p_params ->> 'is_special_issue')::boolean else is_special_issue end,
        digital_isbn = case when v_ed.programme_code = 'AICIC' and p_params ? 'digital_isbn' then nullif(trim(p_params ->> 'digital_isbn'), '') else digital_isbn end,
        print_isbn = case when v_ed.programme_code = 'AICIC' and p_params ? 'print_isbn' then nullif(trim(p_params ->> 'print_isbn'), '') else print_isbn end,
        conference_dates = case when v_ed.programme_code = 'AICIC' and p_params ? 'conference_dates' then nullif(trim(p_params ->> 'conference_dates'), '') else conference_dates end,
        conference_format = case when v_ed.programme_code = 'AICIC' and p_params ? 'conference_format' then nullif(trim(p_params ->> 'conference_format'), '') else conference_format end,
        editorial_notes = coalesce(nullif(trim(p_params ->> 'editorial_notes'), ''), editorial_notes),
        updated_at = clock_timestamp()
    where id = p_edition_id;

  -- Defect 9: Emergency unbind recompacts subsequent item_order
  elsif p_action = 'emergency_unbind' then
    v_item_id := (p_params ->> 'item_id')::uuid;

    select item_order into v_deleted_order
    from public.edition_items
    where id = v_item_id and edition_id = p_edition_id;

    if not found then
      raise exception 'Target item not found in edition.';
    end if;

    delete from public.edition_items where id = v_item_id and edition_id = p_edition_id;

    update public.edition_items
    set item_order = item_order - 1,
        article_number = 'ART-' || lpad((item_order - 1)::text, 3, '0'),
        updated_at = clock_timestamp()
    where edition_id = p_edition_id and item_order > v_deleted_order;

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

-- 4. Public Catalogue RPC (Defect 3: Returns published only, excludes archived)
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
  where e.status = 'published' -- Defect 3: strictly published only; archived editions are withdrawn
    and (p_programme is null or e.programme_code = p_programme)
  order by e.publication_year desc, e.publication_month desc nulls last, e.volume_number desc nulls last, e.issue_number desc nulls last;
$$;

-- 5. RLS Policies & Grants (Defect 8: AJIC editor/admin; AICIC committee/admin)
alter table public.programme_editions enable row level security;
alter table public.edition_items enable row level security;

revoke all on public.programme_editions from public, anon;
revoke all on public.edition_items from public, anon;

drop policy if exists programme_editions_staff_read on public.programme_editions;
create policy programme_editions_staff_read on public.programme_editions
for select to authenticated
using (
  (programme_code = 'AJIC' and public.has_programme_role('AJIC', array['editor', 'admin'])) or
  (programme_code = 'AICIC' and public.has_programme_role('AICIC', array['committee', 'admin']))
);

drop policy if exists edition_items_staff_read on public.edition_items;
create policy edition_items_staff_read on public.edition_items
for select to authenticated
using (
  exists (
    select 1 from public.programme_editions e
    where e.id = edition_items.edition_id and (
      (e.programme_code = 'AJIC' and public.has_programme_role('AJIC', array['editor', 'admin'])) or
      (e.programme_code = 'AICIC' and public.has_programme_role('AICIC', array['committee', 'admin']))
    )
  )
);

revoke all on function
  public.create_programme_edition(text, text, text, integer, integer, integer, integer, text, boolean, text, text, text, text),
  public.update_edition_metadata(uuid, text, integer, integer, integer, integer, text, boolean, text, text, text, text),
  public.bind_submission_to_edition(uuid, uuid, text, text),
  public.unbind_submission_from_edition(uuid, uuid),
  public.swap_edition_item_order(uuid, uuid, text),
  public.update_edition_item_metadata(uuid, text, text, text, boolean),
  public.transition_edition_status(uuid, text),
  public.admin_override_edition_action(uuid, text, jsonb, text)
from public, anon;

grant execute on function
  public.create_programme_edition(text, text, text, integer, integer, integer, integer, text, boolean, text, text, text, text),
  public.update_edition_metadata(uuid, text, integer, integer, integer, integer, text, boolean, text, text, text, text),
  public.bind_submission_to_edition(uuid, uuid, text, text),
  public.unbind_submission_from_edition(uuid, uuid),
  public.swap_edition_item_order(uuid, uuid, text),
  public.update_edition_item_metadata(uuid, text, text, text, boolean),
  public.transition_edition_status(uuid, text),
  public.admin_override_edition_action(uuid, text, jsonb, text)
to authenticated;

grant execute on function public.public_published_catalogue(text) to public, anon, authenticated;

-- 6. Verified Seeds: Idempotent Against Both ID and Natural-Key Conflicts (Defect 2)
do $$
declare
  v_existing_ajic_id uuid;
  v_existing_aicic_id uuid;
begin
  perform set_config('asp.allow_edition_override', 'on', true);

  -- Defect 2: Check for existing AJIC Vol 1 Issue 1 by natural key OR ID
  select id into v_existing_ajic_id
  from public.programme_editions
  where (programme_code = 'AJIC' and volume_number = 1 and issue_number = 1 and coalesce(is_special_issue, false) = false)
     or id = '11111111-1111-4111-8111-111111111111'::uuid
  limit 1;

  if v_existing_ajic_id is not null then
    update public.programme_editions
    set programme_code = 'AJIC',
        kind = 'journal_issue',
        title = 'AJIC Volume 1, Issue 1 (October 2026)',
        status = 'published',
        publication_year = 2026,
        publication_month = 10,
        publication_precision = 'month',
        volume_number = 1,
        issue_number = 1,
        issue_month = 'October',
        is_special_issue = false,
        issn_online = '3115-6282',
        issn_print = '3115-6274',
        licence = 'CC BY 4.0',
        licensing_note = null,
        published_at = coalesce(published_at, clock_timestamp()),
        updated_at = clock_timestamp()
    where id = v_existing_ajic_id;
  else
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
      clock_timestamp()
    );
  end if;

  -- Defect 2: Check for existing AICIC 2027 by natural key OR ID
  select id into v_existing_aicic_id
  from public.programme_editions
  where (programme_code = 'AICIC' and publication_year = 2027)
     or id = '22222222-2222-4222-8222-222222222222'::uuid
  limit 1;

  if v_existing_aicic_id is not null then
    update public.programme_editions
    set programme_code = 'AICIC',
        kind = 'conference_proceedings',
        title = 'AICIC 2027 Conference Proceedings',
        publication_year = 2027,
        publication_precision = 'month',
        digital_isbn = '978-978-64444-7-5',
        print_isbn = '978-978-64444-8-2',
        conference_dates = '14–15 August 2027',
        conference_format = 'Fully Virtual',
        licence = null,
        licensing_note = null,
        updated_at = clock_timestamp()
    where id = v_existing_aicic_id;
  else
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
    );
  end if;
end;
$$;
