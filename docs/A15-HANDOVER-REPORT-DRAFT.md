# AbbaComms Scholarly Portal (ASP) — A15 Acceptance & Handover Report (DRAFT — NOT FINAL)

> **DRAFT FOR SANUSI'S REVIEW AND EXACT APPROVAL ONLY.**  
> Nothing in this document may be shared with Prof. Abba until every **OUTSTANDING** live row below is completed, verified by Muse, and explicitly approved by Sanusi.

---

## 1. Portal Summary

- **Production URL:** `https://scholarly.abbacomms.com/`
- **Repository / Branch:** `ai-AbbaComms/abbacomms-scholarly-submission-portal` (`codex/portal-foundation`)
- **Automated Verification:** `npm run typecheck` (0 errors), `npm test` (**69/69 passing**), `npm run build` (all 28 routes built cleanly).
- **Production Database:** All migrations through `202612260001_phase2_overlap_hard_block_and_ajic_categories.sql` applied live in Supabase (confirmed 26 December 2026).

---

## 2. Verified Live Public & Database Milestones (PASS)

- **Branding, Responsive Layout & Accessibility (A3–A5, A14, Audit 11):** Official colours (`#00275D`, `#00AA3C`/`#007A2B`, `#C89B3C`), equal AICIC/AJIC logo frames, `0px` horizontal overflow across Desktop (`1280×800`), Tablet (`900×800`), and True Mobile (`375×812`, 3× DPR, touch emulation), non-obscuring floating controls (`0` fixed bottom-left back-to-top buttons, `0` Support FAB collisions across all anchor targets and footer links).
- **Official AICIC 2027 & AJIC Facts (A6–A8, Guidelines Alignment):**
  - **AICIC 2027:** 14–15 August 2027 (fully virtual), 4 official academic tracks, 3 paper categories (`Full paper`, `Short paper`, `Extended abstract`), opens 16 January 2027 (00:00 WAT), deadline 31 March 2027 (23:59 WAT), proceedings ISBNs (`978-978-64444-7-5` digital / `978-978-64444-8-2` print), `"Registration fees will be announced."`, `PDF, DOC, or DOCX`.
  - **AJIC:** April Issue & October Issue, Print ISSN `3115-6274`, Online ISSN `3115-6282`, peer-reviewed open-access (CC BY 4.0, authors retain copyright), APC USD 150 after acceptance only (waivers before submitting), 7 official focus areas (+ Education & Sustainability cross-cutting), all 6 official article types (`Research article`, `Review paper`, `Case study`, `Policy brief`, `Commentary`, `Summit and special report`), editable Microsoft Word (`.doc`, `.docx`) required.
- **Pre-Launch Safety:** Both AICIC (`scheduled`) and AJIC (`closed_draft`) display pre-launch draft-only wording (`Prepare Your Draft`, `Prepare AICIC Draft`, `Prepare AJIC Draft`) while keeping AJIC's Call for Papers visible.
- **Auth Redesign (`8c75e9b` + `e34ed60`, Pexels `8069404` recorded in `docs/IMAGE-CREDITS.md`):** 50/50 full-height desktop photo split (desktop **LIVE PASS**, `0px` vertical scroll on Sign-In; mobile phone check pending owner confirmation), `Forgot password?` below password, `Create account` without arrow, and reduced-motion micro-interactions.
- **Database Hardening (`202612260001` Applied Live):** DB-level overlap hard block active on `record_screening`, `record_chair_recommendation`, `record_final_decision`, and `upsert_production_record`; `programme_settings.categories` synced to 3 AICIC + 6 AJIC official types.
- **Published Catalogue & SEO (A13 v8, Audit 11):** `/sitemap.xml` and `/robots.txt` HTTP 200; `/catalogue` displays only `AJIC Volume 1, Issue 1 — October 2026` (zero invented articles, zero live DOI minting).

---

## 3. A15 Acceptance Matrix (Outstanding Live Rows Clearly Marked)

| # | A15 Verification Row | Automated / Code Proof | Live Production Status |
| :--- | :--- | :--- | :--- |
| 1 | Production DB migration `202612260001` applied (overlap RPC hard block + 6 AJIC categories) | **Automated PASS** | **LIVE PASS** (owner-confirmed 26 Dec 2026) |
| 2 | Authenticated Author wizard intake gate (`AICIC` scheduled + `AJIC` closed_draft draft save & submit block) | **Automated PASS** (`createSubmissionAction` executable test, 0 DB writes) | **OUTSTANDING** — pending owner live credentialed session |
| 3 | Duplicate / overlap screening hard block in live session (Screening → Chair → Decision → Production) | **Automated PASS** (all 4 transitions blocked while `Pending review`) | **OUTSTANDING** — pending owner live credentialed session |
| 4 | Double-anonymous peer review (separate Author & Reviewer accounts; zero author PII visible to Reviewer) | **Automated PASS** (RLS + blinded RPC contract tests) | **OUTSTANDING** — pending owner live credentialed session |
| 5 | Track Chair track-scope isolation (assigned track visible/actionable; other tracks blocked) | **Automated PASS** (`assertTrackChairScope` + RPC checks) | **OUTSTANDING** — pending owner live credentialed session |
| 6 | Admin People & Roles (Grant → Suspend → Resume → Reorder tracks + last-admin / self-admin guards) | **Automated PASS** (lifecycle & advisory lock tests) | **OUTSTANDING** — pending owner live credentialed session |
| 7 | Scoped CSV report export & `[TEST]` data isolation / purge | **Automated PASS** (`isTestSubmission` / `isTestProfile` filters) | **OUTSTANDING** — pending owner live credentialed session |
| 8 | Signed-in Scopus Readiness panel (non-guarantee notice) & Admin AJIC catalogue binding | **Automated PASS** (Scopus notice + A13 v8 contract tests) | **OUTSTANDING** — pending owner live credentialed session |
| 9 | Auth & receipt email delivery (`AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>`) | **Automated PASS** (outbox retry & branded templates) | **OUTSTANDING** — Resend domain Verified, Send Email hook live, and `EMAIL_FROM` updated; pending post-rate-limit password-reset sender/link retest, remaining auth flows, and failed receipt retry proof |
| 10 | DOI metadata preparation (validation/storage only; zero live DOI minting) | **Automated PASS** | **N/A (Held — preparation only)** |

---

## 4. Held Items (Untouched Pending Prof. Abba's Decisions)

- **AICIC 2027 registration fee amount** — displays `"Registration fees will be announced."`
- **AICIC proceedings licensing terms** — not published pending Prof. Abba's approval
- **AIN voting** — later phase
- **`aicic.` / `ajic.` subdomains** — not created or promoted
- **Live DOI minting / registration** — held (preparation only)
- **Official public intake launch** — both programmes remain in pre-launch draft-only mode until Admin enables them
- **External Google Form submission link retirement** — flagged for Prof. Abba's decision on when to retire/redirect any existing Google Form link on `abbacomms.com` to ASP upon official launch
