-- Reproducible Scratch-DB Verification Suite for A13 v8 Edition Management & Catalogue
-- Executed by scripts/run-a13-v8-scratch-proof.sh against an isolated PostgreSQL 16 container
-- after replaying all production migrations (202612190001..202612240009) + A13 v8 SQL.

\set ON_ERROR_STOP on

\echo '================================================================================'
\echo 'SCRATCH DATABASE VERIFICATION REPORT — A13 v8 SPECIFICATION PROOF'
\echo '================================================================================'

-- Seed test users, roles, profiles, submissions, and production records for proof
do $$
declare
  v_admin_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_ajic_editor_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  v_aicic_committee_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  v_author_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
  v_testimony_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
  v_contest_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6';
  v_test_underscore_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7';
  v_test_bracket_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8';
  v_sample_example_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
begin
  -- Insert synthetic auth.users rows
  insert into auth.users (id, email) values
    (v_admin_id, 'admin@abbacomms.edu.ng'),
    (v_ajic_editor_id, 'editor@abbacomms.edu.ng'),
    (v_aicic_committee_id, 'committee@abbacomms.edu.ng'),
    (v_author_id, 'author@unimaid.edu.ng'),
    (v_testimony_id, 'testimony@unimaid.edu.ng'),
    (v_contest_id, 'contest@abu.edu.ng'),
    (v_test_underscore_id, 'test_account@abbacomms.edu.ng'),
    (v_test_bracket_id, 'bot@abbacomms.edu.ng'),
    (v_sample_example_id, 'qa@example.com')
  on conflict (id) do nothing;

  -- Upsert profiles (including Testimony-style legitimate profiles and test-marker profiles; email is on auth.users)
  insert into public.profiles (user_id, display_name, affiliation, country, orcid) values
    (v_admin_id, 'Portal Administrator', 'AbbaComms Research', 'Nigeria', '0000-0002-1825-0097'),
    (v_ajic_editor_id, 'Dr. Amina Bello', 'University of Abuja', 'Nigeria', '0000-0001-5109-3700'),
    (v_aicic_committee_id, 'Prof. Musa Ibrahim', 'Ahmadu Bello University', 'Nigeria', null),
    (v_author_id, 'Dr. Chinedu Okafor', 'University of Maiduguri', 'Nigeria', null),
    (v_testimony_id, 'Testimony Peters', 'University of Maiduguri', 'Nigeria', '0000-0002-9079-593X'),
    (v_contest_id, 'Attestation Officer', 'Ahmadu Bello University', 'Ghana', null),
    (v_test_underscore_id, 'test_user_sandbox', 'Sandbox Org', 'Nigeria', '0000-0002-1825-0097'),
    (v_test_bracket_id, '[test] Automated Runner', 'Sandbox Org', 'Nigeria', null),
    (v_sample_example_id, 'Sample_Runner', 'Example Corp', 'Nigeria', null)
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    affiliation = excluded.affiliation,
    country = excluded.country,
    orcid = excluded.orcid;

  -- Assign programme roles
  insert into public.programme_roles (user_id, programme_code, role) values
    (v_admin_id, 'AJIC', 'admin'),
    (v_admin_id, 'AICIC', 'admin'),
    (v_ajic_editor_id, 'AJIC', 'editor'),
    (v_aicic_committee_id, 'AICIC', 'committee'),
    (v_author_id, 'AJIC', 'author'),
    (v_author_id, 'AICIC', 'author')
  on conflict do nothing;
end $$;

-- ============================================================================
-- TEST 1 (Defect 5): Seed initial state has NULL published_at (month precision)
-- ============================================================================
do $$
declare
  v_ajic record;
  v_aicic record;
begin
  select * into v_ajic from public.programme_editions
  where programme_code = 'AJIC' and volume_number = 1 and issue_number = 1 and coalesce(is_special_issue, false) = false;
  if not found then raise exception 'FAIL T1: Seed AJIC Vol 1 Issue 1 missing'; end if;
  if v_ajic.status <> 'published' then raise exception 'FAIL T1: Seed AJIC status expected published, got %', v_ajic.status; end if;
  if v_ajic.published_at is not null then raise exception 'FAIL T1: Seed AJIC invented published_at (%)', v_ajic.published_at; end if;
  if v_ajic.publication_precision <> 'month' then raise exception 'FAIL T1: Expected month precision'; end if;

  select * into v_aicic from public.programme_editions
  where programme_code = 'AICIC' and publication_year = 2027;
  if not found then raise exception 'FAIL T1: Seed AICIC 2027 missing'; end if;
  if v_aicic.status <> 'open' then raise exception 'FAIL T1: Seed AICIC status expected open, got %', v_aicic.status; end if;
  if v_aicic.published_at is not null then raise exception 'FAIL T1: Seed AICIC published_at should be null'; end if;

  raise notice '[PASS] Test 1: Verified seeds created cleanly with month precision and NULL published_at (no invented timestamp).';
end $$;

-- ============================================================================
-- TEST 2 (Security): Anon cannot SELECT base tables (42501 permission denied)
-- ============================================================================
do $$
declare
  v_denied_ed boolean := false;
  v_denied_it boolean := false;
begin
  execute 'set local role anon';
  begin
    perform * from public.programme_editions limit 1;
  exception when insufficient_privilege then
    v_denied_ed := true;
  end;
  begin
    perform * from public.edition_items limit 1;
  exception when insufficient_privilege then
    v_denied_it := true;
  end;
  execute 'reset role';

  if not v_denied_ed or not v_denied_it then
    raise exception 'FAIL T2: anon must receive 42501 permission denied on base tables';
  end if;
  raise notice '[PASS] Test 2: Anon cannot SELECT programme_editions or edition_items (42501 permission denied).';
end $$;

-- ============================================================================
-- TEST 3 (Defect 4): get_scopus_readiness_metrics() executes cleanly and counts
-- "Testimony Peters" + "Attestation Officer" while excluding test_/sample_/[test]
-- ============================================================================
do $$
declare
  v_metrics jsonb;
  v_profiles_total integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_metrics := public.get_scopus_readiness_metrics();
  v_profiles_total := (v_metrics ->> 'profiles_total')::integer;

  -- 6 legitimate profiles: admin, editor, committee, author, Testimony Peters, Attestation Officer (contest@...)
  -- 3 excluded test-marker profiles: test_user_sandbox (test_account@), [test] Automated Runner, Sample_Runner (qa@example.com)
  if v_profiles_total <> 6 then
    raise exception 'FAIL T3: Expected 6 non-test profiles (including Testimony Peters & contest@), got %. Metrics: %', v_profiles_total, v_metrics;
  end if;

  if not (v_metrics ? 'orcid_completeness_pct' and v_metrics ? 'affiliation_completeness_pct' and v_metrics ? 'author_countries') then
    raise exception 'FAIL T3: Expected 0009 metric keys missing from %', v_metrics;
  end if;

  raise notice '[PASS] Test 3 (Defect 4): get_scopus_readiness_metrics() executes cleanly, counts "Testimony Peters" & "contest@abu.edu.ng" (6/6), and excludes "test_user_sandbox", "[test]", and "Sample_Runner".';
end $$;

-- ============================================================================
-- TEST 4 (Role mapping): AJIC restricted to editor/admin; AICIC to committee/admin
-- ============================================================================
do $$
declare
  v_rejected_aicic_on_ajic boolean := false;
  v_rejected_ajic_on_aicic boolean := false;
begin
  -- AICIC committee cannot create AJIC edition
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', true);
  begin
    perform public.create_programme_edition('AJIC', 'journal_issue', 'Unauthorised AJIC Issue', 2027, 4, 2, 1, 'April', false);
  exception when others then
    if sqlerrm ilike '%Editorial or administrator access required for AJIC%' then
      v_rejected_aicic_on_ajic := true;
    else
      raise;
    end if;
  end;

  -- AJIC editor cannot create AICIC edition
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', true);
  begin
    perform public.create_programme_edition('AICIC', 'conference_proceedings', 'Unauthorised AICIC 2028', 2028);
  exception when others then
    if sqlerrm ilike '%Committee or administrator access required for AICIC%' then
      v_rejected_ajic_on_aicic := true;
    else
      raise;
    end if;
  end;

  if not v_rejected_aicic_on_ajic or not v_rejected_ajic_on_aicic then
    raise exception 'FAIL T4: Strict programme role isolation failed';
  end if;
  raise notice '[PASS] Test 4: Strict role mapping blocks AICIC committee on AJIC and AJIC editor on AICIC.';
end $$;

-- ============================================================================
-- TEST 5 (Defects 1 & 6): AICIC 2027->2028 year change clears 2027 constants;
-- non-2027 create leaves conference_format NULL; 2027 ISBNs/dates rejected on 2028;
-- publish requires conference_format + valid 2028 ISBNs/dates.
-- ============================================================================
do $$
declare
  v_aicic_2027_id uuid;
  v_aicic_2028_id uuid;
  v_ed record;
  v_track_id uuid;
  v_sub_pub_id uuid;
  v_rejected boolean;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', true); -- AICIC committee

  select id into v_aicic_2027_id from public.programme_editions where programme_code = 'AICIC' and publication_year = 2027;

  -- Defect 1a: Move open AICIC 2027 edition to 2028 via update_edition_metadata -> must clear 2027 ISBNs/dates/format
  perform public.update_edition_metadata(v_aicic_2027_id, p_publication_year => 2028);
  select * into v_ed from public.programme_editions where id = v_aicic_2027_id;
  if v_ed.publication_year <> 2028 or v_ed.digital_isbn is not null or v_ed.print_isbn is not null or v_ed.conference_dates is not null or v_ed.conference_format is not null then
    raise exception 'FAIL T5a: Leaving 2027 must clear 2027 constants, got %', row_to_json(v_ed);
  end if;

  -- Defect 1b: Re-applying 2027 ISBN onto 2028 edition must be rejected
  v_rejected := false;
  begin
    perform public.update_edition_metadata(v_aicic_2027_id, p_digital_isbn => '978-978-64444-7-5');
  exception when others then
    if sqlerrm ilike '%cannot reuse official AICIC 2027 ISBN%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T5b: Non-2027 edition accepted 2027 ISBN'; end if;

  -- Defect 1c: Re-applying 2027 conference dates onto 2028 edition must be rejected
  v_rejected := false;
  begin
    perform public.update_edition_metadata(v_aicic_2027_id, p_conference_dates => '14–15 August 2027');
  exception when others then
    if sqlerrm ilike '%cannot reuse official AICIC 2027 conference dates%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T5c: Non-2027 edition accepted 2027 dates'; end if;

  -- Restore seed edition back to 2027 -> must automatically restore official 2027 constants
  perform public.update_edition_metadata(v_aicic_2027_id, p_publication_year => 2027);
  select * into v_ed from public.programme_editions where id = v_aicic_2027_id;
  if v_ed.digital_isbn <> '978-978-64444-7-5' or v_ed.print_isbn <> '978-978-64444-8-2' or v_ed.conference_dates <> '14–15 August 2027' or v_ed.conference_format <> 'Fully Virtual' then
    raise exception 'FAIL T5d: Returning to 2027 must set official 2027 constants, got %', row_to_json(v_ed);
  end if;

  -- Defect 6: Creating AICIC 2028 with no format leaves conference_format NULL (does NOT default to Fully Virtual)
  v_aicic_2028_id := public.create_programme_edition('AICIC', 'conference_proceedings', 'AICIC 2028 Conference Proceedings', 2028);
  select * into v_ed from public.programme_editions where id = v_aicic_2028_id;
  if v_ed.conference_format is not null or v_ed.digital_isbn is not null or v_ed.print_isbn is not null or v_ed.conference_dates is not null then
    raise exception 'FAIL T5e: Future AICIC 2028 invented metadata/format: %', row_to_json(v_ed);
  end if;

  -- Create a Published AICIC submission & bind to 2028
  select id into v_track_id from public.tracks where programme_code = 'AICIC' and active = true limit 1;
  insert into public.submissions (reference, programme_code, track_id, category, title, abstract, keywords, stage)
  values ('AICIC28-0001', 'AICIC', v_track_id, 'Full paper', 'Edge AI Systems for West African Grids', 'Abstract text for 2028 paper.', 'AI, energy', 'Final files received')
  returning id into v_sub_pub_id;
  insert into public.submission_authors (submission_id, display_name, email, affiliation, author_order, is_corresponding)
  values (v_sub_pub_id, 'Dr. Chinedu Okafor', 'author@unimaid.edu.ng', 'University of Maiduguri', 1, true);
  insert into public.production_records (submission_id, programme_code, production_stage, final_files_verified, metadata_verified, duplicate_gate_passed)
  values (v_sub_pub_id, 'AICIC', 'Published', true, true, true);

  perform public.bind_submission_to_edition(v_aicic_2028_id, v_sub_pub_id, '1-12', null);

  -- Supply ISBNs and dates but leave conference_format NULL -> publish must FAIL (Defect 6)
  perform public.update_edition_metadata(
    v_aicic_2028_id,
    p_digital_isbn => '978-978-99999-1-1',
    p_print_isbn => '978-978-99999-2-8',
    p_conference_dates => '12–13 August 2028'
  );
  v_rejected := false;
  begin
    perform public.transition_edition_status(v_aicic_2028_id, 'published');
  exception when others then
    if sqlerrm ilike '%requires conference format for publication%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T5f: Publishing AICIC 2028 without conference_format should have failed'; end if;

  -- Supply conference_format -> publish succeeds
  perform public.update_edition_metadata(v_aicic_2028_id, p_conference_format => 'Hybrid (Abuja & Virtual)');
  perform public.transition_edition_status(v_aicic_2028_id, 'published');

  raise notice '[PASS] Test 5 (Defects 1 & 6): AICIC 2027->2028 clears 2027 constants, rejects 2027 ISBNs/dates on 2028, leaves non-2027 conference_format NULL until supplied, and requires format at publish.';
end $$;

-- ============================================================================
-- TEST 6 (Defect 3): Unpublished (Accepted / Awaiting production) manuscripts
-- may be bound, MUST block edition publish, and MUST be absent from public catalogue!
-- ============================================================================
do $$
declare
  v_ajic_v2_id uuid;
  v_track_id uuid;
  v_sub_accepted_id uuid;
  v_sub_published_id uuid;
  v_rejected boolean := false;
  v_cat_items jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', true); -- AJIC editor

  v_ajic_v2_id := public.create_programme_edition('AJIC', 'journal_issue', 'AJIC Volume 2, Issue 1 (April 2027)', 2027, 4, 2, 1, 'April', false);

  select id into v_track_id from public.tracks where programme_code = 'AJIC' and active = true limit 1;

  -- Submission A: Accepted stage, production_stage = 'Awaiting production' (NOT Published)
  insert into public.submissions (reference, programme_code, track_id, category, title, abstract, keywords, stage)
  values ('AJIC27-ACC-001', 'AJIC', v_track_id, 'Research article', 'Unpublished Accepted Manuscript Secret Title', 'Confidential pre-publication abstract.', 'draft, secret', 'Accepted')
  returning id into v_sub_accepted_id;
  insert into public.submission_authors (submission_id, display_name, email, affiliation, author_order, is_corresponding)
  values (v_sub_accepted_id, 'Dr. Prepub Author', 'prepub@unimaid.edu.ng', 'University of Maiduguri', 1, true);
  insert into public.production_records (submission_id, programme_code, production_stage)
  values (v_sub_accepted_id, 'AJIC', 'Awaiting production');

  -- Submission B: Final files received + production_stage = 'Published'
  insert into public.submissions (reference, programme_code, track_id, category, title, abstract, keywords, stage)
  values ('AJIC27-PUB-002', 'AJIC', v_track_id, 'Research article', 'Published Scholarly Article', 'Public scholarly abstract.', 'communication, policy', 'Final files received')
  returning id into v_sub_published_id;
  insert into public.submission_authors (submission_id, display_name, email, affiliation, author_order, is_corresponding)
  values (v_sub_published_id, 'Dr. Amina Bello', 'editor@abbacomms.edu.ng', 'University of Abuja', 1, true);
  insert into public.production_records (submission_id, programme_code, production_stage, final_files_verified, metadata_verified, duplicate_gate_passed)
  values (v_sub_published_id, 'AJIC', 'Published', true, true, true);

  -- Bind BOTH (bind stays wider)
  perform public.bind_submission_to_edition(v_ajic_v2_id, v_sub_accepted_id, '1-10', null);
  perform public.bind_submission_to_edition(v_ajic_v2_id, v_sub_published_id, '11-24', '10.5555/ajic.2027.02');

  -- Publish MUST FAIL because Submission A is not in Published production stage
  begin
    perform public.transition_edition_status(v_ajic_v2_id, 'published');
  exception when others then
    if sqlerrm ilike '%not yet in Published production stage%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then
    raise exception 'FAIL T6a: Publishing edition with Accepted/Awaiting-production item should have failed';
  end if;

  -- Unbind Submission A, publish edition with Submission B
  perform public.unbind_submission_from_edition(v_ajic_v2_id, v_sub_accepted_id);
  perform public.transition_edition_status(v_ajic_v2_id, 'published');

  -- Defence-in-depth: even if an Accepted item is force-inserted into a published edition under override,
  -- public_published_catalogue() MUST NOT expose it to anon!
  perform set_config('asp.allow_edition_override', 'on', true);
  insert into public.edition_items (edition_id, submission_id, programme_code, item_order, article_number)
  values (v_ajic_v2_id, v_sub_accepted_id, 'AJIC', 2, 'ART-002');
  perform set_config('asp.allow_edition_override', 'off', true);

  execute 'set local role anon';
  select items into v_cat_items from public.public_published_catalogue('AJIC') where id = v_ajic_v2_id;
  execute 'reset role';

  if jsonb_array_length(v_cat_items) <> 1 or (v_cat_items -> 0 ->> 'title') <> 'Published Scholarly Article' then
    raise exception 'FAIL T6b: Accepted-stage item leaked into public_published_catalogue: %', v_cat_items;
  end if;

  -- Verify no submission_id or internal_notes leaked
  if (v_cat_items -> 0) ? 'submission_id' or (v_cat_items -> 0) ? 'internal_notes' then
    raise exception 'FAIL T6c: Internal fields leaked into public catalogue: %', v_cat_items;
  end if;

  -- Clean up the forced test item via admin override emergency_unbind
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', true);
  perform public.admin_override_edition_action(
    v_ajic_v2_id,
    'emergency_unbind',
    jsonb_build_object('item_id', (select id from public.edition_items where submission_id = v_sub_accepted_id)),
    'Cleaning up forced pre-pub item in verification suite'
  );

  raise notice '[PASS] Test 6 (Defect 3): Accepted/Awaiting-production item may bind, blocks edition publish, and is strictly absent from public_published_catalogue() for anon.';
end $$;

-- ============================================================================
-- TEST 7 (Defects 1 & 2): admin_override_edition_action('update_metadata')
-- rejects mismatched AJIC month, non-April/October standard AJIC issue,
-- nulling AICIC ISBNs/dates/format, and 2027->2028 bypass without 2028 metadata.
-- ============================================================================
do $$
declare
  v_ajic_v2_id uuid;
  v_aicic_2028_id uuid;
  v_rejected boolean;
  v_ed record;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', true); -- admin
  select id into v_ajic_v2_id from public.programme_editions where programme_code = 'AJIC' and volume_number = 2 and issue_number = 1;
  select id into v_aicic_2028_id from public.programme_editions where programme_code = 'AICIC' and publication_year = 2028;

  -- 7a: AJIC mismatched month name/number rejected
  v_rejected := false;
  begin
    perform public.admin_override_edition_action(
      v_ajic_v2_id, 'update_metadata',
      '{"publication_month": 4, "issue_month": "October"}'::jsonb,
      'Testing override rejects mismatched AJIC month'
    );
  exception when others then
    if sqlerrm ilike '%does not match publication month%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T7a: Override accepted mismatched AJIC month'; end if;

  -- 7b: AJIC non-April/October standard issue rejected
  v_rejected := false;
  begin
    perform public.admin_override_edition_action(
      v_ajic_v2_id, 'update_metadata',
      '{"publication_month": 6, "issue_month": "June", "is_special_issue": false}'::jsonb,
      'Testing override rejects non-April/October standard AJIC issue'
    );
  exception when others then
    if sqlerrm ilike '%Standard AJIC issues must be published in April (4) or October (10)%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T7b: Override accepted June for standard AJIC issue'; end if;

  -- 7c: AICIC published edition cannot null out digital_isbn via override
  v_rejected := false;
  begin
    perform public.admin_override_edition_action(
      v_aicic_2028_id, 'update_metadata',
      '{"digital_isbn": null}'::jsonb,
      'Testing override rejects nulling published AICIC ISBN'
    );
  exception when others then
    if sqlerrm ilike '%requires a valid digital ISBN%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T7c: Override nulled published AICIC digital_isbn'; end if;

  -- 7d: AICIC published edition cannot null out conference_format via override
  v_rejected := false;
  begin
    perform public.admin_override_edition_action(
      v_aicic_2028_id, 'update_metadata',
      '{"conference_format": ""}'::jsonb,
      'Testing override rejects nulling published AICIC format'
    );
  exception when others then
    if sqlerrm ilike '%requires conference format for publication%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T7d: Override nulled published AICIC conference_format'; end if;

  -- 7e: AICIC published 2028 edition cannot set 2027 ISBN via override
  v_rejected := false;
  begin
    perform public.admin_override_edition_action(
      v_aicic_2028_id, 'update_metadata',
      '{"digital_isbn": "978-978-64444-7-5"}'::jsonb,
      'Testing override rejects 2027 ISBN on 2028 AICIC edition'
    );
  exception when others then
    if sqlerrm ilike '%cannot reuse official AICIC 2027 ISBN%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T7e: Override allowed 2027 ISBN on 2028 AICIC edition'; end if;

  -- 7e2: AICIC 2027->2029 via admin_override_edition_action clears 2027 constants (never freezes 2027 ISBNs onto non-2027)
  perform public.admin_override_edition_action(
    (select id from public.programme_editions where programme_code = 'AICIC' and publication_year = 2027),
    'update_metadata',
    '{"publication_year": 2029}'::jsonb,
    'Testing override clears 2027 constants when leaving 2027'
  );
  select * into v_ed from public.programme_editions where programme_code = 'AICIC' and publication_year = 2029;
  if not found or v_ed.digital_isbn is not null or v_ed.print_isbn is not null or v_ed.conference_dates is not null or v_ed.conference_format is not null then
    raise exception 'FAIL T7e2: Override leaving 2027 froze 2027 constants: %', row_to_json(v_ed);
  end if;
  -- Restore back to 2027 via override -> restores 2027 constants
  perform public.admin_override_edition_action(
    v_ed.id, 'update_metadata',
    '{"publication_year": 2027}'::jsonb,
    'Restoring AICIC 2027 seed year after override test'
  );
  select * into v_ed from public.programme_editions where id = v_ed.id;
  if v_ed.digital_isbn <> '978-978-64444-7-5' or v_ed.conference_format <> 'Fully Virtual' then
    raise exception 'FAIL T7e3: Override entering 2027 did not restore official constants: %', row_to_json(v_ed);
  end if;

  -- 7f: Valid override metadata update succeeds & logs audit
  perform public.admin_override_edition_action(
    v_ajic_v2_id, 'update_metadata',
    '{"title": "AJIC Volume 2, Issue 1 (April 2027 — Corrected)", "editorial_notes": "Board ratification note"}'::jsonb,
    'Correcting published issue title per editorial board'
  );
  select * into v_ed from public.programme_editions where id = v_ajic_v2_id;
  if v_ed.title <> 'AJIC Volume 2, Issue 1 (April 2027 — Corrected)' then
    raise exception 'FAIL T7f: Valid override update did not persist';
  end if;

  raise notice '[PASS] Test 7 (Defects 1 & 2): admin_override_edition_action rejects invalid AJIC month/standard-issue and AICIC null/2027-ISBN overrides while allowing valid audited corrections.';
end $$;

-- ============================================================================
-- TEST 8 (Item lock, DOI sentinel, Swap, Single-edition binding, Archive exclusion)
-- ============================================================================
do $$
declare
  v_ajic_v2_id uuid;
  v_ajic_v3_id uuid;
  v_aicic_2028_id uuid;
  v_track_id uuid;
  v_s1 uuid;
  v_s2 uuid;
  v_item1 uuid;
  v_item2 uuid;
  v_pub_item record;
  v_rejected boolean;
  v_item_check record;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', true); -- AJIC editor
  select id into v_ajic_v2_id from public.programme_editions where programme_code = 'AJIC' and volume_number = 2 and issue_number = 1;
  select id into v_aicic_2028_id from public.programme_editions where programme_code = 'AICIC' and publication_year = 2028;

  v_ajic_v3_id := public.create_programme_edition('AJIC', 'journal_issue', 'AJIC Volume 3, Issue 1 (October 2027)', 2027, 10, 3, 1, 'October', false);

  -- Move-out from published edition blocked by trigger
  select * into v_pub_item from public.edition_items where edition_id = v_ajic_v2_id limit 1;
  v_rejected := false;
  begin
    update public.edition_items set edition_id = v_ajic_v3_id where id = v_pub_item.id;
  exception when others then
    if sqlerrm ilike '%Cannot move or modify items from a published or archived edition%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T8a: Move-out from published edition was not blocked'; end if;

  -- Duplicate binding across editions rejected
  v_rejected := false;
  begin
    perform public.bind_submission_to_edition(v_ajic_v3_id, v_pub_item.submission_id, '1-8', null);
  exception when others then
    if sqlerrm ilike '%already bound to an edition%' then v_rejected := true; else raise; end if;
  end;
  if not v_rejected then raise exception 'FAIL T8b: Submission allowed in two editions'; end if;

  -- Swap & DOI sentinel preservation
  select id into v_track_id from public.tracks where programme_code = 'AJIC' and active = true limit 1;
  insert into public.submissions (reference, programme_code, track_id, category, title, abstract, keywords, stage)
  values
    ('AJIC27-SWP-001', 'AJIC', v_track_id, 'Research article', 'Swap Paper Alpha', 'Abstract A', 'alpha', 'Accepted'),
    ('AJIC27-SWP-002', 'AJIC', v_track_id, 'Research article', 'Swap Paper Beta', 'Abstract B', 'beta', 'Accepted');
  select id into v_s1 from public.submissions where reference = 'AJIC27-SWP-001';
  select id into v_s2 from public.submissions where reference = 'AJIC27-SWP-002';

  v_item1 := public.bind_submission_to_edition(v_ajic_v3_id, v_s1, '1-10', '10.5555/ajic.swap.01');
  v_item2 := public.bind_submission_to_edition(v_ajic_v3_id, v_s2, '11-20', null);

  perform public.swap_edition_item_order(v_ajic_v3_id, v_item1, 'down');
  perform public.update_edition_item_metadata(v_item1, p_page_range => '12-22'); -- p_update_doi defaults false -> DOI preserved
  select * into v_item_check from public.edition_items where id = v_item1;
  if v_item_check.item_order <> 2 or v_item_check.doi <> '10.5555/ajic.swap.01' or v_item_check.page_range <> '12-22' then
    raise exception 'FAIL T8c: Swap or DOI preservation failed: %', row_to_json(v_item_check);
  end if;

  -- Archive AICIC 2028 -> excluded from public_published_catalogue()
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', true);
  perform public.transition_edition_status(v_aicic_2028_id, 'archived');
  if exists (select 1 from public.public_published_catalogue('AICIC') where id = v_aicic_2028_id) then
    raise exception 'FAIL T8d: Archived edition still returned by public_published_catalogue';
  end if;

  raise notice '[PASS] Test 8: Move-out lock, single-edition binding, swap order, DOI sentinel preservation, and archived catalogue exclusion all verified.';
end $$;

-- ============================================================================
-- TEST 9 (Defect 5 prep): Archive AJIC Vol 1 Issue 1, customize its title, AND
-- create a dual-row scenario where fixed UUID & natural key are separate rows!
-- ============================================================================
do $$
declare
  v_custom_ajic_id uuid := '99999999-9999-4999-8999-999999999991';
  v_ajic_v1_id uuid;
begin
  perform set_config('asp.allow_edition_override', 'on', true);

  -- Replace seed AJIC Vol 1 Issue 1 with an archived, operator-renamed row on a custom UUID,
  -- AND place an unrelated AJIC Vol 9 Issue 1 on the fixed seed UUID 11111111-...!
  delete from public.programme_editions where id = '11111111-1111-4111-8111-111111111111'::uuid;

  insert into public.programme_editions (
    id, programme_code, kind, title, status, publication_year, publication_month, publication_precision,
    volume_number, issue_number, issue_month, is_special_issue, issn_online, issn_print, licence, licensing_note, published_at
  ) values (
    '11111111-1111-4111-8111-111111111111'::uuid,
    'AJIC', 'journal_issue', 'Unrelated Edition Holding Fixed Seed UUID', 'open',
    2030, 4, 'month', 9, 1, 'April', false, '3115-6282', '3115-6274', 'CC BY 4.0', null, null
  );

  insert into public.programme_editions (
    id, programme_code, kind, title, status, publication_year, publication_month, publication_precision,
    volume_number, issue_number, issue_month, is_special_issue, issn_online, issn_print, licence, licensing_note, published_at
  ) values (
    v_custom_ajic_id,
    'AJIC', 'journal_issue', 'Operator Custom Title — Archived Vol 1 Issue 1', 'archived',
    2026, 10, 'month', 1, 1, 'October', false, '3115-6282', '3115-6274', 'CC BY 4.0', null, null
  );
end $$;
