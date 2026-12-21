# Backend foundation

The migration in `migrations/` defines the first shared database model for AICIC and AJIC. It is designed for a **new Supabase project** and has not been applied to a live service. It includes programme-specific roles and tracks, confidential author metadata, submissions, private file metadata, reviewer assignments, reviews, decisions, settings, and administrative records.

## Security boundary

- Manuscript storage is private. Files are addressed by submission UUID and require a row-level access check.
- Reviewer-facing manuscript rows do not contain author identity fields. Author details live in `submission_authors`, which reviewers cannot select directly.
- Reviews, assignments, and decisions have row-level read policies. Direct writes to workflow tables are intentionally not granted in this first migration; later workflow functions/server actions must validate role, programme, current stage, conflict status, and allowed state transition together.
- The SQL is a starting point for review, not a production security approval. It has not been applied to a Supabase instance or exercised against a live Postgres version. Validate it with a disposable project and role-by-role access tests before any real manuscript is stored.

## Next implementation tasks

1. Confirm the organization-owned Supabase project and access model. Do not put the service-role key in browser code or commit secrets.
2. Install the official SSR/client packages when the npm registry or approved package mirror is available; commit the generated lockfile.
3. Add server-side auth/session handling and role-provisioning. Public signup must never grant chair, editor, or admin privileges.
4. Add narrowly scoped database functions or server actions for submission creation, author rows, reviewer response/COI, review submission, chair recommendation, committee/editor decision, revisions, final files, and audit/outbox records.
5. Add an invited-reviewer COI preview that exposes only the minimum metadata required before accepting an assignment. Do not grant access to the manuscript file before acceptance and conflict checks.
6. Add private upload/download handling with file validation, quotas, version history, and safe file names.
7. Verify row-level access using accounts for every role, including cross-programme, wrong-track, unassigned-reviewer, declined-reviewer, and second-author cases.
8. Verify backup and restore, quota alerts, email delivery, and the no-cost limits before pilot approval.

The migration uses `Africa/Lagos` for programme display configuration. Store instants as `timestamptz`; render WAT as UTC+1 and show the author’s local time alongside it.
