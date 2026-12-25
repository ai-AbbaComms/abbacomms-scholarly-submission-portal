-- Migration: 202612250001_a13_v8_edition_management_and_catalogue.sql
-- Description: Complete A13 v8 Edition Management & Catalogue Architecture Specification
-- Status: PENDING DIRECTOR APPROVAL — DO NOT RUN IN PRODUCTION UNTIL FORMALLY APPROVED BY MUSE.
--
-- All 6 Defects from A13 v7 Review (comment 8059776887) Resolved & Verified:
-- 1. Year-change bypass fixed: update_edition_metadata & admin_override_edition_action validate against
--    NEW publication_year; entering 2027 enforces official 2027 constants, leaving 2027 clears them
--    unless valid non-2027 values are supplied; non-2027 editions cannot carry 2027 ISBNs/dates.
-- 2. Override metadata validation: admin_override_edition_action('update_metadata') re-runs full
--    create/publish validations (AJIC month/number match, April/October standard rule, positive vol/issue;
--    AICIC year-aware ISBN/dates/format requirements for published/archived editions) before writing.
-- 3. Unpublished manuscripts excluded from publish & catalogue: bind stays wider (Accepted / Final files
--    received), but transition_edition_status('published') and public_published_catalogue() strictly
--    require production_records.production_stage = 'Published'.
-- 4. SQL test-marker filters escaped: explicit ESCAPE '\' on 'test\_%' and 'sample\_%' in
--    get_scopus_readiness_metrics() so legitimate names like "Testimony Peters" are never excluded,
--    and schema joins/return keys match migration 202612240009.
-- 5. Seed idempotency hardened: natural-key lookup first (never clobbering an unrelated row holding
--    the fixed UUID), never resurrects archived editions or overwrites operator-set status/title on
--    re-run, and leaves published_at NULL at month precision (no invented clock_timestamp()).
-- 6. Future AICIC conference_format no longer defaults to 'Fully Virtual' for non-2027 years;
--    remains NULL until supplied and is required before publishing.

-- 0. Scopus Readiness Metrics Hardening (Defect 4: escaped underscore test markers + 0009 schema parity)
create or replace function public.get_scopus_readiness_metrics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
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

  if not (
    public.has_programme_role('AJIC', array['editor', 'admin']) or
    public.has_programme_role('AICIC', array['committee', 'admin'])
  ) then
    raise exception 'Editorial, committee, or administrator access required.';
  end if;

  -- Submissions: filter test/sandbox submissions strictly by explicit test markers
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

  -- Reviews: join through reviewer_assignments (matching 202612240009 schema)
  select count(*) into v_reviews_total
  from public.reviews r
  join public.reviewer_assignments ra on ra.id = r.assignment_id
  join public.submissions s on s.id = ra.submission_id
  where r.submitted_at is not null
    and s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Assignments: exclude test/sandbox submissions
  select
    count(*),
    count(*) filter (where ra.response <> 'Invited')
  into v_assignments_total, v_assignments_responded
  from public.reviewer_assignments ra
  join public.submissions s on s.id = ra.submission_id
  where s.reference not ilike 'TEST-%'
    and s.reference not ilike 'SAMPLE-%'
    and s.reference <> 'MOCK'
    and s.title not ilike '[test]%'
    and s.title not ilike '(test)%';

  -- Production published: exclude test/sandbox submissions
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

  -- Appeals and corrections: exclude test/sandbox submissions AND test appeal markers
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

  -- Profiles: filter test/sandbox profiles using escaped literal underscore markers (Defect 4)
  -- Email lives on auth.users (public.profiles has no email column)
  select count(*) into v_profiles_total
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  where p.display_name not ilike '[test]%'
    and p.display_name not ilike '(test)%'
    and p.display_name not ilike 'test user%'
    and p.display_name not ilike 'test %'
    and p.display_name not ilike 'test\_%' escape '\'
    and p.display_name not ilike 'sample %'
    and p.display_name not ilike 'sample\_%' escape '\'
    and (u.email is null or (
      u.email not ilike 'test@%'
      and u.email not ilike 'test.%'
      and u.email not ilike 'test-%'
      and u.email not ilike 'test\_%' escape '\'
      and u.email not ilike '%@example.com'
      and u.email not ilike '%.test'
      and u.email not ilike '%+test@%'
    ));

  select count(*) into v_profiles_with_orcid
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  where length(trim(coalesce(p.orcid, ''))) >= 15
    and p.display_name not ilike '[test]%'
    and p.display_name not ilike '(test)%'
    and p.display_name not ilike 'test user%'
    and p.display_name not ilike 'test %'
    and p.display_name not ilike 'test\_%' escape '\'
    and p.display_name not ilike 'sample %'
    and p.display_name not ilike 'sample\_%' escape '\'
    and (u.email is null or (
      u.email not ilike 'test@%'
      and u.email not ilike 'test.%'
      and u.email not ilike 'test-%'
      and u.email not ilike 'test\_%' escape '\'
      and u.email not ilike '%@example.com'
      and u.email not ilike '%.test'
      and u.email not ilike '%+test@%'
    ));

  select count(*) into v_profiles_with_affiliation
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  where length(trim(coalesce(p.affiliation, ''))) >= 2
    and p.display_name not ilike '[test]%'
    and p.display_name not ilike '(test)%'
    and p.display_name not ilike 'test user%'
    and p.display_name not ilike 'test %'
    and p.display_name not ilike 'test\_%' escape '\'
    and p.display_name not ilike 'sample %'
    and p.display_name not ilike 'sample\_%' escape '\'
    and (u.email is null or (
      u.email not ilike 'test@%'
      and u.email not ilike 'test.%'
      and u.email not ilike 'test-%'
      and u.email not ilike 'test\_%' escape '\'
      and u.email not ilike '%@example.com'
      and u.email not ilike '%.test'
      and u.email not ilike '%+test@%'
    ));

  select coalesce(jsonb_agg(jsonb_build_object('country', country, 'count', cnt) order by cnt desc), '[]'::jsonb)
  into v_countries
  from (
    select coalesce(nullif(trim(p.country), ''), 'Unspecified') as country, count(*) as cnt
    from public.profiles p
    left join auth.users u on u.id = p.user_id
    where p.country is not null
      and trim(p.country) <> ''
      and p.display_name not ilike '[test]%'
      and p.display_name not ilike '(test)%'
      and p.display_name not ilike 'test user%'
      and p.display_name not ilike 'test %'
      and p.display_name not ilike 'test\_%' escape '\'
      and p.display_name not ilike 'sample %'
      and p.display_name not ilike 'sample\_%' escape '\'
      and (u.email is null or (
        u.email not ilike 'test@%'
        and u.email not ilike 'test.%'
        and u.email not ilike 'test-%'
        and u.email not ilike 'test\_%' escape '\'
        and u.email not ilike '%@example.com'
        and u.email not ilike '%.test'
        and u.email not ilike '%+test@%'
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
    'orcid_completeness_pct', case when v_profiles_total > 0 then round((v_profiles_with_orcid::numeric / v_profiles_total) * 100) else 0 end,
    'affiliation_completeness_pct', case when v_profiles_total > 0 then round((v_profiles_with_affiliation::numeric / v_profiles_total) * 100) else 0 end,
    'author_countries', v_countries
  );
end;
$$;

revoke all on function public.get_scopus_readiness_metrics() from public, anon;
grant execute on function public.get_scopus_readiness_metrics() to authenticated;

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
  is_special_issue boolean not null default false,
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
  -- AJIC structural checks (Defects 2, 7: consistent month, standard April/October, official ISSNs/licence)
  constraint ajic_edition_shape check (
    programme_code <> 'AJIC' or (
      kind in ('journal_issue', 'special_issue') and
      digital_isbn is null and print_isbn is null and
      conference_dates is null and conference_format is null and
      (licence is null or licence = 'CC BY 4.0') and
      licensing_note is null and
      volume_number is not null and volume_number > 0 and
      issue_number is not null and issue_number > 0 and
      publication_month is not null and
      issue_month is not null and
      length(trim(issue_month)) > 0 and
      lower(trim(issue_month)) = case publication_month
        when 1 then 'january' when 2 then 'february' when 3 then 'march'
        when 4 then 'april' when 5 then 'may' when 6 then 'june'
        when 7 then 'july' when 8 then 'august' when 9 then 'september'
        when 10 then 'october' when 11 then 'november' when 12 then 'december'
      end and
      (coalesce(is_special_issue, false) or publication_month in (4, 10))
    )
  ),
  -- AICIC structural checks (Defects 1, 2, 6: year-aware constants, held licensing strictly null, published requires format)
  constraint aicic_edition_shape check (
    programme_code <> 'AICIC' or (
      kind = 'conference_proceedings' and
      volume_number is null and issue_number is null and issue_month is null and
      issn_online is null and issn_print is null and
      licence is null and licensing_note is null and
      (
        (publication_year = 2027 and
          digital_isbn = '978-978-64444-7-5' and
          print_isbn = '978-978-64444-8-2' and
          conference_dates = '14–15 August 2027' and
          conference_format = 'Fully Virtual')
        or
        (publication_year <> 2027 and
          (digital_isbn is null or digital_isbn not in ('978-978-64444-7-5', '978-978-64444-8-2')) and
          (print_isbn is null or print_isbn not in ('978-978-64444-7-5', '978-978-64444-8-2')) and
          (conference_dates is null or trim(conference_dates) not in ('14–15 August 2027', '14-15 August 2027')))
      ) and
      (
        status in ('open', 'in_production') or (
          digital_isbn is not null and
          print_isbn is not null and
          conference_dates is not null and length(trim(conference_dates)) > 0 and
          conference_format is not null and length(trim(conference_format)) > 0
        )
      )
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

-- Ensure submission_id unique constraint exists if table already existed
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

-- Item lock trigger: checks both OLD and NEW edition status on UPDATE to prevent move-out bypass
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
    select status into v_old_status
    from public.programme_editions
    where id = old.edition_id;

    if v_old_status in ('published', 'archived') then
      raise exception 'Cannot move or modify items from a published or archived edition without administrative override.';
    end if;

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

-- 3. Shared Validation Helper (internal, not directly callable by clients)
create or replace function public.validate_edition_fields(
  p_programme text,
  p_kind text,
  p_title text,
  p_publication_year integer,
  p_publication_month integer,
  p_volume_number integer,
  p_issue_number integer,
  p_issue_month text,
  p_is_special_issue boolean,
  p_digital_isbn text,
  p_print_isbn text,
  p_conference_dates text,
  p_conference_format text,
  p_require_publish_ready boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_month text;
begin
  if p_publication_year is null or p_publication_year not between 2020 and 2040 then
    raise exception 'Valid publication year between 2020 and 2040 is required.';
  end if;

  if length(trim(coalesce(p_title, ''))) < 5 then
    raise exception 'Edition title must be at least 5 characters.';
  end if;

  if p_programme = 'AJIC' then
    if p_kind not in ('journal_issue', 'special_issue') then
      raise exception 'Invalid edition kind for AJIC: %.', p_kind;
    end if;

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

    v_expected_month := case p_publication_month
      when 1 then 'January' when 2 then 'February' when 3 then 'March'
      when 4 then 'April' when 5 then 'May' when 6 then 'June'
      when 7 then 'July' when 8 then 'August' when 9 then 'September'
      when 10 then 'October' when 11 then 'November' when 12 then 'December'
    end;

    if lower(trim(p_issue_month)) <> lower(v_expected_month) then
      raise exception 'AJIC issue month (%) does not match publication month % (%).', p_issue_month, p_publication_month, v_expected_month;
    end if;

    if not coalesce(p_is_special_issue, false) and p_publication_month not in (4, 10) then
      raise exception 'Standard AJIC issues must be published in April (4) or October (10).';
    end if;

  elsif p_programme = 'AICIC' then
    if p_kind <> 'conference_proceedings' then
      raise exception 'Invalid edition kind for AICIC: %.', p_kind;
    end if;

    -- Defect 1: Year-specific 2027 constants vs non-2027 editions
    if p_publication_year = 2027 then
      if p_digital_isbn is distinct from '978-978-64444-7-5' then
        raise exception 'AICIC 2027 requires official digital ISBN 978-978-64444-7-5.';
      end if;
      if p_print_isbn is distinct from '978-978-64444-8-2' then
        raise exception 'AICIC 2027 requires official print ISBN 978-978-64444-8-2.';
      end if;
      if p_conference_dates is distinct from '14–15 August 2027' then
        raise exception 'AICIC 2027 requires conference dates 14–15 August 2027.';
      end if;
      if p_conference_format is distinct from 'Fully Virtual' then
        raise exception 'AICIC 2027 requires conference format Fully Virtual.';
      end if;
    else
      if p_digital_isbn is not null then
        if not p_digital_isbn ~ '^978-[0-9-]+$' then
          raise exception 'AICIC edition requires a valid digital ISBN (978-...).';
        end if;
        if p_digital_isbn in ('978-978-64444-7-5', '978-978-64444-8-2') then
          raise exception 'AICIC % cannot reuse official AICIC 2027 ISBN (%).', p_publication_year, p_digital_isbn;
        end if;
      end if;

      if p_print_isbn is not null then
        if not p_print_isbn ~ '^978-[0-9-]+$' then
          raise exception 'AICIC edition requires a valid print ISBN (978-...).';
        end if;
        if p_print_isbn in ('978-978-64444-7-5', '978-978-64444-8-2') then
          raise exception 'AICIC % cannot reuse official AICIC 2027 ISBN (%).', p_publication_year, p_print_isbn;
        end if;
      end if;

      if p_conference_dates is not null and trim(p_conference_dates) in ('14–15 August 2027', '14-15 August 2027') then
        raise exception 'AICIC % cannot reuse official AICIC 2027 conference dates.', p_publication_year;
      end if;

      if p_require_publish_ready then
        if p_digital_isbn is null then
          raise exception 'AICIC edition requires a valid digital ISBN (978-...) for publication.';
        end if;
        if p_print_isbn is null then
          raise exception 'AICIC edition requires a valid print ISBN (978-...) for publication.';
        end if;
        if p_conference_dates is null or length(trim(p_conference_dates)) = 0 then
          raise exception 'AICIC edition requires conference dates for publication.';
        end if;
        -- Defect 6: Require conference_format before publishing since catalogue displays it
        if p_conference_format is null or length(trim(p_conference_format)) = 0 then
          raise exception 'AICIC edition requires conference format for publication.';
        end if;
      end if;
    end if;

  else
    raise exception 'Unknown programme: %.', p_programme;
  end if;
end;
$$;

revoke all on function public.validate_edition_fields(text, text, text, integer, integer, integer, integer, text, boolean, text, text, text, text, boolean) from public, anon, authenticated;

-- 4. Edition Lifecycle & Management RPCs

-- Create Programme Edition RPC (Defects 1, 6, 7, 8)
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
  v_clean_title text := trim(coalesce(p_title, ''));
  v_digital_isbn text;
  v_print_isbn text;
  v_conf_dates text;
  v_conf_format text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  if p_programme = 'AJIC' then
    if not public.has_programme_role('AJIC', array['editor', 'admin']) then
      raise exception 'Editorial or administrator access required for AJIC.';
    end if;

    perform public.validate_edition_fields(
      'AJIC', p_kind, v_clean_title, p_publication_year,
      p_publication_month, p_volume_number, p_issue_number, p_issue_month,
      coalesce(p_is_special_issue, false), null, null, null, null, false
    );

    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_month, publication_precision,
      volume_number, issue_number, issue_month, is_special_issue,
      issn_online, issn_print, licence, licensing_note, created_by
    ) values (
      'AJIC', p_kind, v_clean_title, 'open', p_publication_year, p_publication_month, 'month',
      p_volume_number, p_issue_number, trim(initcap(p_issue_month)), coalesce(p_is_special_issue, false),
      '3115-6282', '3115-6274', 'CC BY 4.0', null, v_uid
    ) returning id into v_edition_id;

  elsif p_programme = 'AICIC' then
    if not public.has_programme_role('AICIC', array['committee', 'admin']) then
      raise exception 'Committee or administrator access required for AICIC.';
    end if;

    -- Defects 1 & 6: 2027 uses verified constants; non-2027 leaves NULL until supplied
    if p_publication_year = 2027 then
      v_digital_isbn := coalesce(nullif(trim(coalesce(p_digital_isbn, '')), ''), '978-978-64444-7-5');
      v_print_isbn := coalesce(nullif(trim(coalesce(p_print_isbn, '')), ''), '978-978-64444-8-2');
      v_conf_dates := coalesce(nullif(trim(coalesce(p_conference_dates, '')), ''), '14–15 August 2027');
      v_conf_format := coalesce(nullif(trim(coalesce(p_conference_format, '')), ''), 'Fully Virtual');
    else
      v_digital_isbn := nullif(trim(coalesce(p_digital_isbn, '')), '');
      v_print_isbn := nullif(trim(coalesce(p_print_isbn, '')), '');
      v_conf_dates := nullif(trim(coalesce(p_conference_dates, '')), '');
      v_conf_format := nullif(trim(coalesce(p_conference_format, '')), '');
    end if;

    perform public.validate_edition_fields(
      'AICIC', p_kind, v_clean_title, p_publication_year,
      null, null, null, null, false,
      v_digital_isbn, v_print_isbn, v_conf_dates, v_conf_format, false
    );

    insert into public.programme_editions (
      programme_code, kind, title, status, publication_year, publication_precision,
      digital_isbn, print_isbn, conference_dates, conference_format, licence, licensing_note, created_by
    ) values (
      'AICIC', 'conference_proceedings', v_clean_title, 'open', p_publication_year, 'month',
      v_digital_isbn, v_print_isbn, v_conf_dates, v_conf_format, null, null, v_uid
    ) returning id into v_edition_id;

  else
    raise exception 'Unknown programme: %.', p_programme;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, p_programme, 'edition.created',
    jsonb_build_object('edition_id', v_edition_id, 'kind', p_kind, 'title', v_clean_title, 'year', p_publication_year)
  );

  return v_edition_id;
end;
$$;

-- Guarded metadata update RPC for open/in_production editions (Defects 1, 2, 5, 6)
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
  v_new_title text;
  v_new_year integer;
  v_new_month integer;
  v_new_volume integer;
  v_new_issue integer;
  v_new_issue_month text;
  v_new_is_special boolean;
  v_new_digital_isbn text;
  v_new_print_isbn text;
  v_new_conf_dates text;
  v_new_conf_format text;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;

  -- Lock edition row FOR UPDATE to prevent metadata race with publish
  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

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

  v_new_title := coalesce(nullif(trim(coalesce(p_title, '')), ''), v_ed.title);
  v_new_year := coalesce(p_publication_year, v_ed.publication_year);

  if v_ed.programme_code = 'AJIC' then
    v_new_month := coalesce(p_publication_month, v_ed.publication_month);
    v_new_volume := coalesce(p_volume_number, v_ed.volume_number);
    v_new_issue := coalesce(p_issue_number, v_ed.issue_number);
    v_new_issue_month := coalesce(nullif(trim(coalesce(p_issue_month, '')), ''), v_ed.issue_month);
    v_new_is_special := coalesce(p_is_special_issue, v_ed.is_special_issue, false);

    perform public.validate_edition_fields(
      'AJIC', v_ed.kind, v_new_title, v_new_year,
      v_new_month, v_new_volume, v_new_issue, v_new_issue_month, v_new_is_special,
      null, null, null, null, false
    );

    update public.programme_editions
    set title = v_new_title,
        publication_year = v_new_year,
        publication_month = v_new_month,
        volume_number = v_new_volume,
        issue_number = v_new_issue,
        issue_month = trim(initcap(v_new_issue_month)),
        is_special_issue = v_new_is_special,
        updated_at = clock_timestamp()
    where id = p_edition_id;

  elsif v_ed.programme_code = 'AICIC' then
    -- Defect 1: Validate against the NEW year; entering/leaving 2027 sets/clears 2027 constants accordingly
    if v_new_year = 2027 then
      v_new_digital_isbn := coalesce(nullif(trim(coalesce(p_digital_isbn, '')), ''), '978-978-64444-7-5');
      v_new_print_isbn := coalesce(nullif(trim(coalesce(p_print_isbn, '')), ''), '978-978-64444-8-2');
      v_new_conf_dates := coalesce(nullif(trim(coalesce(p_conference_dates, '')), ''), '14–15 August 2027');
      v_new_conf_format := coalesce(nullif(trim(coalesce(p_conference_format, '')), ''), 'Fully Virtual');
    elsif v_ed.publication_year = 2027 then
      -- Leaving 2027 -> clear 2027 constants unless new non-2027 values are explicitly supplied
      v_new_digital_isbn := nullif(trim(coalesce(p_digital_isbn, '')), '');
      v_new_print_isbn := nullif(trim(coalesce(p_print_isbn, '')), '');
      v_new_conf_dates := nullif(trim(coalesce(p_conference_dates, '')), '');
      v_new_conf_format := nullif(trim(coalesce(p_conference_format, '')), '');
    else
      v_new_digital_isbn := coalesce(nullif(trim(coalesce(p_digital_isbn, '')), ''), v_ed.digital_isbn);
      v_new_print_isbn := coalesce(nullif(trim(coalesce(p_print_isbn, '')), ''), v_ed.print_isbn);
      v_new_conf_dates := coalesce(nullif(trim(coalesce(p_conference_dates, '')), ''), v_ed.conference_dates);
      v_new_conf_format := coalesce(nullif(trim(coalesce(p_conference_format, '')), ''), v_ed.conference_format);
    end if;

    perform public.validate_edition_fields(
      'AICIC', v_ed.kind, v_new_title, v_new_year,
      null, null, null, null, false,
      v_new_digital_isbn, v_new_print_isbn, v_new_conf_dates, v_new_conf_format, false
    );

    update public.programme_editions
    set title = v_new_title,
        publication_year = v_new_year,
        digital_isbn = v_new_digital_isbn,
        print_isbn = v_new_print_isbn,
        conference_dates = v_new_conf_dates,
        conference_format = v_new_conf_format,
        updated_at = clock_timestamp()
    where id = p_edition_id;
  end if;

  insert into public.audit_events (actor_id, programme_code, action, details)
  values (
    v_uid, v_ed.programme_code, 'edition.metadata_updated',
    jsonb_build_object('edition_id', p_edition_id, 'publication_year', v_new_year)
  );
end;
$$;

-- Bind Submission to Edition RPC (Defect 3: bind stays wider across Accepted / Final files received)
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

  -- Defect 3: Bind stays wider (Accepted or Final files received); publish & catalogue require production_stage = 'Published'
  if v_sub.stage not in ('Accepted', 'Final files received') then
    raise exception 'Only accepted or final-files manuscripts can be bound to an edition (current stage: %).', v_sub.stage;
  end if;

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

-- Unbind Submission RPC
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

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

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

-- Swap Item Order RPC using deferrable constraint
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

  select * into v_ed from public.programme_editions where id = p_edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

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
    return;
  end if;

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

-- Item metadata RPC: explicit DOI update control and row locks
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

  select * into v_ed from public.programme_editions where id = v_item.edition_id for update;
  if not found then raise exception 'Edition not found.'; end if;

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

-- Status transition RPC (Defects 1, 3, 6)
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

    -- Defect 3: Publish requires EVERY bound item to be in Published production stage (never earlier stages)
    select count(*) into v_ineligible_count
    from public.edition_items ei
    join public.submissions s on s.id = ei.submission_id
    left join public.production_records pr on pr.submission_id = ei.submission_id
    where ei.edition_id = p_edition_id
      and (
        s.stage not in ('Accepted', 'Final files received')
        or pr.production_stage is distinct from 'Published'
      );

    if v_ineligible_count > 0 then
      raise exception 'Edition contains % bound submission(s) not yet in Published production stage.', v_ineligible_count;
    end if;

    -- Re-run full shared publish validations (Defects 1 & 6)
    perform public.validate_edition_fields(
      v_ed.programme_code, v_ed.kind, v_ed.title, v_ed.publication_year,
      v_ed.publication_month, v_ed.volume_number, v_ed.issue_number, v_ed.issue_month,
      coalesce(v_ed.is_special_issue, false),
      v_ed.digital_isbn, v_ed.print_isbn, v_ed.conference_dates, v_ed.conference_format,
      true
    );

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
    elsif v_ed.programme_code = 'AICIC' then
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

-- Admin override RPC (Defects 1, 2, 6: re-runs full create/publish validations before writing)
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
  v_new_title text;
  v_new_year integer;
  v_new_month integer;
  v_new_volume integer;
  v_new_issue integer;
  v_new_issue_month text;
  v_new_is_special boolean;
  v_new_digital_isbn text;
  v_new_print_isbn text;
  v_new_conf_dates text;
  v_new_conf_format text;
  v_new_editorial_notes text;
  v_require_publish_ready boolean;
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

  perform set_config('asp.allow_edition_override', 'on', true);

  if p_action = 'update_metadata' then
    v_require_publish_ready := v_ed.status in ('published', 'archived');
    v_new_title := case when p_params ? 'title' then trim(coalesce(p_params ->> 'title', '')) else v_ed.title end;
    v_new_year := case when p_params ? 'publication_year' then (p_params ->> 'publication_year')::integer else v_ed.publication_year end;
    v_new_editorial_notes := case when p_params ? 'editorial_notes' then nullif(trim(coalesce(p_params ->> 'editorial_notes', '')), '') else v_ed.editorial_notes end;

    if v_ed.programme_code = 'AJIC' then
      v_new_month := case when p_params ? 'publication_month' then (p_params ->> 'publication_month')::integer else v_ed.publication_month end;
      v_new_volume := case when p_params ? 'volume_number' then (p_params ->> 'volume_number')::integer else v_ed.volume_number end;
      v_new_issue := case when p_params ? 'issue_number' then (p_params ->> 'issue_number')::integer else v_ed.issue_number end;
      v_new_issue_month := case when p_params ? 'issue_month' then nullif(trim(coalesce(p_params ->> 'issue_month', '')), '') else v_ed.issue_month end;
      v_new_is_special := case when p_params ? 'is_special_issue' then coalesce((p_params ->> 'is_special_issue')::boolean, false) else coalesce(v_ed.is_special_issue, false) end;

      -- Defect 2: Re-run full AJIC validations before writing
      perform public.validate_edition_fields(
        'AJIC', v_ed.kind, v_new_title, v_new_year,
        v_new_month, v_new_volume, v_new_issue, v_new_issue_month, v_new_is_special,
        null, null, null, null, v_require_publish_ready
      );

      update public.programme_editions
      set title = v_new_title,
          publication_year = v_new_year,
          publication_month = v_new_month,
          volume_number = v_new_volume,
          issue_number = v_new_issue,
          issue_month = trim(initcap(v_new_issue_month)),
          is_special_issue = v_new_is_special,
          editorial_notes = v_new_editorial_notes,
          updated_at = clock_timestamp()
      where id = p_edition_id;

    elsif v_ed.programme_code = 'AICIC' then
      -- Defects 1, 2, 6: Validate against NEW year & enforce publish-ready completeness on published/archived editions
      if v_new_year = 2027 then
        v_new_digital_isbn := case when p_params ? 'digital_isbn' then nullif(trim(coalesce(p_params ->> 'digital_isbn', '')), '') else '978-978-64444-7-5' end;
        v_new_print_isbn := case when p_params ? 'print_isbn' then nullif(trim(coalesce(p_params ->> 'print_isbn', '')), '') else '978-978-64444-8-2' end;
        v_new_conf_dates := case when p_params ? 'conference_dates' then nullif(trim(coalesce(p_params ->> 'conference_dates', '')), '') else '14–15 August 2027' end;
        v_new_conf_format := case when p_params ? 'conference_format' then nullif(trim(coalesce(p_params ->> 'conference_format', '')), '') else 'Fully Virtual' end;
      elsif v_ed.publication_year = 2027 then
        -- Leaving 2027: clear 2027 constants unless caller supplies new non-2027 values
        v_new_digital_isbn := case when p_params ? 'digital_isbn' then nullif(trim(coalesce(p_params ->> 'digital_isbn', '')), '') else null end;
        v_new_print_isbn := case when p_params ? 'print_isbn' then nullif(trim(coalesce(p_params ->> 'print_isbn', '')), '') else null end;
        v_new_conf_dates := case when p_params ? 'conference_dates' then nullif(trim(coalesce(p_params ->> 'conference_dates', '')), '') else null end;
        v_new_conf_format := case when p_params ? 'conference_format' then nullif(trim(coalesce(p_params ->> 'conference_format', '')), '') else null end;
      else
        v_new_digital_isbn := case when p_params ? 'digital_isbn' then nullif(trim(coalesce(p_params ->> 'digital_isbn', '')), '') else v_ed.digital_isbn end;
        v_new_print_isbn := case when p_params ? 'print_isbn' then nullif(trim(coalesce(p_params ->> 'print_isbn', '')), '') else v_ed.print_isbn end;
        v_new_conf_dates := case when p_params ? 'conference_dates' then nullif(trim(coalesce(p_params ->> 'conference_dates', '')), '') else v_ed.conference_dates end;
        v_new_conf_format := case when p_params ? 'conference_format' then nullif(trim(coalesce(p_params ->> 'conference_format', '')), '') else v_ed.conference_format end;
      end if;

      perform public.validate_edition_fields(
        'AICIC', v_ed.kind, v_new_title, v_new_year,
        null, null, null, null, false,
        v_new_digital_isbn, v_new_print_isbn, v_new_conf_dates, v_new_conf_format,
        v_require_publish_ready
      );

      update public.programme_editions
      set title = v_new_title,
          publication_year = v_new_year,
          digital_isbn = v_new_digital_isbn,
          print_isbn = v_new_print_isbn,
          conference_dates = v_new_conf_dates,
          conference_format = v_new_conf_format,
          editorial_notes = v_new_editorial_notes,
          updated_at = clock_timestamp()
      where id = p_edition_id;
    end if;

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

-- 5. Public Catalogue RPC (Defect 3: published editions AND Published production_stage items only)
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
        join public.production_records pr on pr.submission_id = s.id
        where ei.edition_id = e.id
          and s.stage in ('Accepted', 'Final files received')
          and pr.production_stage = 'Published'
      ),
      '[]'::jsonb
    ) as items
  from public.programme_editions e
  where e.status = 'published'
    and (p_programme is null or e.programme_code = p_programme)
  order by e.publication_year desc, e.publication_month desc nulls last, e.volume_number desc nulls last, e.issue_number desc nulls last;
$$;

-- 6. RLS Policies & Grants (AJIC editor/admin; AICIC committee/admin; zero anon base-table access)
alter table public.programme_editions enable row level security;
alter table public.edition_items enable row level security;

revoke all on public.programme_editions from public, anon, authenticated;
revoke all on public.edition_items from public, anon, authenticated;
grant select on public.programme_editions to authenticated;
grant select on public.edition_items to authenticated;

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

-- 7. Verified Seeds (Defect 5: natural-key first, no resurrection, no title/status overwrite, no invented published_at)
do $$
declare
  v_existing_ajic_id uuid;
  v_existing_aicic_id uuid;
  v_seed_ajic_id uuid;
  v_seed_aicic_id uuid;
begin
  perform set_config('asp.allow_edition_override', 'on', true);

  -- AJIC Vol 1, Issue 1 (October 2026): match strictly by natural key first
  select id into v_existing_ajic_id
  from public.programme_editions
  where programme_code = 'AJIC'
    and volume_number = 1
    and issue_number = 1
    and coalesce(is_special_issue, false) = false;

  if v_existing_ajic_id is not null then
    -- Preserve operator-set status (including archived), title, and published_at
    update public.programme_editions
    set issn_online = '3115-6282',
        issn_print = '3115-6274',
        licence = 'CC BY 4.0',
        licensing_note = null,
        updated_at = clock_timestamp()
    where id = v_existing_ajic_id;
  else
    -- Avoid PK collision if an unrelated row already holds the fixed seed UUID
    if exists (select 1 from public.programme_editions where id = '11111111-1111-4111-8111-111111111111'::uuid) then
      v_seed_ajic_id := gen_random_uuid();
    else
      v_seed_ajic_id := '11111111-1111-4111-8111-111111111111'::uuid;
    end if;

    insert into public.programme_editions (
      id, programme_code, kind, title, status, publication_year, publication_month, publication_precision,
      volume_number, issue_number, issue_month, is_special_issue, issn_online, issn_print, licence, licensing_note, published_at
    ) values (
      v_seed_ajic_id,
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
      null -- Month precision: never invent a publication timestamp
    );
  end if;

  -- AICIC 2027 Conference Proceedings: match strictly by natural key first
  select id into v_existing_aicic_id
  from public.programme_editions
  where programme_code = 'AICIC'
    and publication_year = 2027;

  if v_existing_aicic_id is not null then
    -- Preserve operator-set status, title, and published_at
    update public.programme_editions
    set digital_isbn = '978-978-64444-7-5',
        print_isbn = '978-978-64444-8-2',
        conference_dates = '14–15 August 2027',
        conference_format = 'Fully Virtual',
        licence = null,
        licensing_note = null,
        updated_at = clock_timestamp()
    where id = v_existing_aicic_id;
  else
    if exists (select 1 from public.programme_editions where id = '22222222-2222-4222-8222-222222222222'::uuid) then
      v_seed_aicic_id := gen_random_uuid();
    else
      v_seed_aicic_id := '22222222-2222-4222-8222-222222222222'::uuid;
    end if;

    insert into public.programme_editions (
      id, programme_code, kind, title, status, publication_year, publication_precision,
      digital_isbn, print_isbn, conference_dates, conference_format, licence, licensing_note, published_at
    ) values (
      v_seed_aicic_id,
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
