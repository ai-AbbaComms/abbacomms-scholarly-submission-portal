# AbbaComms Scholarly Submission Portal

A shared entry point for the AICIC conference and AJIC journal. Each programme keeps its own submission instructions, editorial policy and decisions.

## Current implementation

- Responsive public landing and programme pages using the approved AbbaComms palette and supplied logos.
- Supabase email/password sign-in, account confirmation and server-managed sessions.
- A signed-in account overview that reads the user profile, programme roles, reviewer assignments and author submission records from Supabase.
- Role workspaces that query live records under Supabase Row Level Security. They do not display the retired fictional sample manuscripts or save workflow changes to browser storage.
- Private manuscript storage bucket and initial database schema in `supabase/migrations/`.

## Important launch status

The deployed portal is not ready to accept real papers. Secure database actions for submission creation, file upload, invitation response and conflict declaration, structured reviews, recommendations, committee decisions, revisions and notifications still need to be implemented and verified. The current author view says intake is closed; the reviewer view keeps unaccepted manuscripts hidden. Do not send real manuscripts through the portal until those workflows, committee settings and access checks have been tested.

An AICIC conference decision is separate from AJIC editorial review. Conference acceptance does not guarantee journal publication or indexing.

## Local development

Use Node.js 20.9 or newer.

```text
npm install
npm run dev
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local` and in the matching Vercel environments. Never use a Supabase secret key or database password in a `NEXT_PUBLIC_` variable or commit one to Git.

Useful commands:

```text
npm run typecheck
npm run build
npm test
```

## Supabase setup

Review the SQL migrations and setup notes in `supabase/` against the organization-owned project before applying them. Confirm that the live project has the expected schema, private `manuscripts` bucket, Row Level Security policies and role-provisioning trigger. The portal must use only the public URL and publishable key in browser-accessible configuration.

Auth URL configuration should use the exact production origin as Site URL and include the production and local auth callback URLs in the redirect allowlist. Email confirmation and password recovery should be tested before inviting real authors.

New public accounts receive low-privilege member roles. Chair, Editor and Administrator roles must be granted separately by authorized staff. Reviewer manuscript access must remain assignment-specific and begin only after the required conflict check and acceptance.

## Review and launch checklist

1. Confirm AICIC and AJIC categories, deadlines, criteria, anonymity and decision rules with the relevant committees.
2. Add server-validated database functions for every workflow transition and write an audit event for each staff action.
3. Implement private file upload/download with type and size validation, version retention and role checks.
4. Add reviewer conflict declaration, invitation response, structured review, Chair recommendation and human committee decision flows.
5. Configure email delivery, notification retries, reports, backup and restore procedures.
6. Verify access with separate accounts for authors, assigned and unassigned reviewers, Chairs, Editors and Administrators, including cross-programme and wrong-track cases.
7. Complete security and restore checks before the portal handles real submissions.

The target is a zero-cost first version where service quotas and limitations permit. Availability, secure backup and restore must be confirmed before launch. AICIC proceedings and the AJIC journal pathway stay separate, and sponsorship must not affect academic review or decisions.

## Photography

The public landing page uses [Busy Diverse Colleagues Working with Documents](https://www.pexels.com/photo/busy-diverse-colleagues-working-with-documents-5273643/) by Monstera Production under the [Pexels license](https://www.pexels.com/license/). The people pictured are illustrative and are not represented as AbbaComms staff or conference participants.
