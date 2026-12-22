# AbbaComms Scholarly Submission & Review Portal

A shared application for AICIC conference papers and AJIC journal manuscripts. Each programme retains its own guidelines, review process and decisions.

## Current foundation

The public landing page, programme entry pages, responsive layout, approved colours and supplied AbbaComms and AICIC logos are in place. The research illustration is an original SVG. The AJIC wordmark is provisional pending an approved journal logo.

The role dashboards currently run as a local demonstration with fictional browser-local data; they do not provide live accounts, shared submissions, file storage or email delivery. Existing programme pages remain the source of current submission instructions.

## Local development

Use Node.js 20.9 or newer and npm.

    npm install
    npm run dev

Open http://localhost:3000.

    npm run typecheck
    npm run build

The public foundation passed a TypeScript check and a production build using packages recovered from the local npm cache. The standard npm registry was unavailable in this environment.

On Windows, if the required versions are already present in the npm cache, run `node scripts/bootstrap-windows-cache.cjs` from the project root as a local fallback. It uses the installed npm cache and Windows tar. A normal `npm install` is preferred when registry access is available. Generate and commit a package lock with the normal installation before team delivery.

## Planned work

1. Confirm programme policies and submission fields with the conference committee and journal team.
2. Build author submissions and tracking, reviewer assignments and reviews.
3. Build the conference Chair and journal editor workflows.
4. Add human decisions, revisions, final files, notifications and administrative reporting.
5. Test both journeys with fictional papers and assess launch readiness.

An optional AICIC-to-AJIC invitation must lead to a separate journal submission and editorial decision. Conference acceptance does not guarantee journal publication or indexing.

## Delivery constraints

The seven-day target is a development goal. Live launch depends on testing, approved policies, specialist assessment and available service capacity. The external service-fee target is $0. No paid services have been activated.

The organization repository could not be cloned from this environment. This local foundation has the intended repository URL configured as its origin. Reconcile it with the organization repository before publishing any commits.


## Role workspaces

Open the public home page and choose **Explore sample workspaces**, or visit
`/workspace/author`. The workspace selector opens the Author, Reviewer,
Track Chair, Journal Editor and Administrator views.

The design workspace supports sample submissions, screening, reviewer responses
and structured reviews, Chair recommendations, human decisions, revision
rounds, final-file records, profile edits, programme settings, deadlines,
notification templates and CSV reports. Use the sample reviewer and track
selectors to explore the corresponding work queues.

Changes are saved in the browser's local storage. File selection records only
a filename. The workspace does not provide live accounts, shared storage,
email delivery or production submission handling. Use fictional information
only. Production readiness remains a separate assessment.

## Backend foundation

The first database migration and its setup notes are in [`supabase/README.md`](supabase/README.md). The migration has not been applied to a live project. Workflow writes remain intentionally disabled until server-side role checks and state-transition functions are implemented and tested. Use fictional records only until then.

## Account connection

The account pages use Supabase Auth with SSR-managed cookies. Copy `.env.example` to `.env.local` and set the Supabase Project URL and Publishable Key there. Add the same two variables to the Vercel project for each environment, then redeploy. Never add a Supabase secret key or database password to a `NEXT_PUBLIC_` variable.

Before testing email confirmation, set the Supabase Auth Site URL to the Vercel production origin and add only the required callback URLs, including the local development callback `http://localhost:3000/auth/callback`. A new account receives Author and Reviewer member roles for both programmes; Chair, Editor and Administrator roles are not self-assigned. The signed-in account page is connected to profiles and roles, while submission handling remains a sample preview until the workflow database actions are added.

Run the workflow tests with `npm test`. The tests cover review targets,
additional invitations and revision rounds.

## Photography

The landing page uses [Busy Diverse Colleagues Working with Documents](https://www.pexels.com/photo/busy-diverse-colleagues-working-with-documents-5273643/) by Monstera Production, available under the [Pexels license](https://www.pexels.com/license/). The people pictured are illustrative and are not presented as AbbaComms staff or participants.
