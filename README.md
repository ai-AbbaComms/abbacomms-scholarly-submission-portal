# AbbaComms Scholarly Submission Portal

A shared scholarly submission and peer-review portal for the **AICIC 2027 Conference** and **AJIC Journal**. Each programme maintains its own tracks, categories, review policy, and independent decision authority.

## Implemented capabilities

- **Live Public & Programme Pages (`/`, `/aicic`, `/ajic`)**: Reads active tracks, categories, review policy, and deadlines from Supabase, displaying deadlines in **WAT (UTC+1)**, **UTC**, and the visitor's **local browser timezone**.
- **Complete Auth & Academic Profile (`/auth/*`, `/account`)**: Supabase SSR sessions, sign-up/sign-in, password reset (`/auth/forgot-password`, `/auth/reset-password`), auth-aware navigation, and live researcher profile editing (display name, affiliation, country, ORCID).
- **End-to-End Live Role Workspaces (`/workspace/[role]`, `/workspace/[role]/submissions/[id]`)**:
  - **Author**: Multi-step manuscript submission wizard with co-authors, private file upload (PDF/DOC/DOCX up to 25 MB), atomic reference generation (`AICIC27-0001` / `AJIC-0001`), 5-stage progress stepper, decision feedback viewer, correction/revision/camera-ready final file uploads, and optional AICIC → AJIC invitation pathway.
  - **Reviewer**: Conflict-of-interest (COI) preview showing only title, abstract, and keywords before acceptance, Accept/Decline/Conflict response workflow, signed manuscript download after acceptance, auto-saved structured review drafts, and confidential editorial comments.
  - **Track Chair (AICIC) & Journal Editor (AJIC)**: Completeness & scope screening, registered reviewer directory with author-conflict guardrails, disagreement alerts for 3rd-review requests, review comparison reports, Chair recommendations, and authorised AJIC editorial decisions.
  - **Administrator**: Formal AICIC Committee decisions, user & role management (grant/revoke Track Chair, Editor, Admin), track & subject management, deadline/policy/template configuration, live CSV export (`/api/reports/csv`), notification outbox monitor, and immutable audit log.
- **Private Storage & Email Pipeline**: Authenticated upload (`/api/files/upload`) and 60-second signed download (`/api/files/[fileId]/download`) backed by the private Supabase `manuscripts` bucket, plus Resend email dispatch (`lib/email.ts`).

## Local development

Use Node.js 20.9 or newer.

```text
npm install
npm run dev
```

Required environment variables in `.env.local` (and Vercel):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Optional environment variables for live email delivery:
- `RESEND_API_KEY`
- `EMAIL_FROM` (e.g. `AbbaComms Scholarly Portal <noreply@abbacomms.com>`)
- `NEXT_PUBLIC_SITE_URL` (e.g. `https://submissions.abbacomms.com`)

Useful commands:

```text
npm run typecheck
npm run build
npm test
```

## Supabase migrations

Apply the SQL migrations in order in your Supabase SQL Editor (or via Supabase CLI):
1. `supabase/migrations/202612190001_initial_portal_schema.sql`
2. `supabase/migrations/202612190002_auth_profile_and_member_roles.sql`
3. `supabase/migrations/202612220001_workflow_rpcs_and_seeds.sql`

To promote your first portal administrator in Supabase SQL Editor:
```sql
insert into public.programme_roles (user_id, programme_code, role)
select id, code, 'admin'
from auth.users, (values ('AICIC'), ('AJIC')) as p(code)
where email = 'your-admin-email@abbacomms.com'
on conflict do nothing;
```

## Academic governance

AICIC conference proceedings and the AJIC journal pathway remain strictly separate. Conference acceptance never guarantees journal publication or indexing, and sponsorship has no influence on academic assignments, recommendations, or decisions.

## Photography

The public landing page uses [Busy Diverse Colleagues Working with Documents](https://www.pexels.com/photo/busy-diverse-colleagues-working-with-documents-5273643/) by Monstera Production under the [Pexels license](https://www.pexels.com/license/).
