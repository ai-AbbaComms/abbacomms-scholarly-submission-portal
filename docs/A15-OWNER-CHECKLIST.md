# A15 Owner Live Walkthrough & Email Checklist (Sanusi)

> Use this step-by-step checklist in a real signed-in browser session on `https://scholarly.abbacomms.com/`.  
> **Privacy rule:** Never paste passwords, tokens, DKIM key values, manuscript files, or real personal emails on public GitHub Issue #1. Prefix any test submissions with `[TEST]` so production metrics stay clean and test rows can be purged cleanly afterward.

---

## Part A — Production SQL Migration (COMPLETED)
- [x] `supabase/migrations/202612260001_phase2_overlap_hard_block_and_ajic_categories.sql` applied in Supabase SQL Editor (confirmed 26 December 2026: AICIC = 3 categories, AJIC = 6 official categories).

---

## Part B — Credentialed Live Walkthrough (Journey Order)

### 1. Authenticated Author Wizard Intake Gate (AICIC & AJIC)
- **Steps:** Sign in as Author → open `/workspace/author?section=new`.
  - Select **AICIC 2027** → confirm draft-only notice (opens 16 January 2027), `"Review & Submit"` disabled, `"Save draft"` works.
  - Switch to **AJIC** → confirm draft-only notice, all **6** official article types visible in Category dropdown, editable Word (`.doc`, `.docx`) format label shown, `"Review & Submit"` disabled, `"Save draft"` works.
- **Evidence to capture:** Screenshot or confirmation note of both programmes' draft-only banners, AJIC 6-category dropdown, and saved draft status.

### 2. Admin People & Roles: Grant, Suspend, Resume, Track Reorder & Lockout Guards
- **Steps:** Sign in as Admin → open `/workspace/admin?section=people` and `/workspace/admin?section=tracks`.
  - Confirm your own Admin row has **Suspend** and **Revoke** disabled (self-admin / last-admin guard).
  - Grant a test Reviewer or Track Chair role to a separate test account → **Suspend** (confirm button switches to **Resume**) → hard reload page (confirm persisted) → **Resume** → hard reload.
  - On **Tracks & Categories**, move a track Up/Down → hard reload page (confirm persisted) → restore original order.
- **Evidence to capture:** Confirmation of self-admin guard disabled, Grant→Suspend→Reload→Resume persistence, and Track reorder→Reload→Restore persistence.

### 3. Overlap Screening Hard Block & Double-Anonymous Review (Separate Role Accounts)
- **Steps:** (Using a `[TEST]` submission in Screening with a `Pending review` similarity flag):
  - As Chair/Editor, attempt to advance Screening (`Complete and in scope`) → confirm blocked with unresolved overlap error.
  - Resolve the flag with an editorial disposition (`>= 10` characters) → advance Screening to `In review`.
  - Invite a **separate** test Reviewer account → sign in as that Reviewer in a private/incognito window → confirm Reviewer sees title/abstract/keywords only (zero author name, email, affiliation, or ORCID) before and after accepting COI.
- **Evidence to capture:** Blocked screening message, resolved disposition confirmation, and Reviewer blinded view confirmation (zero author PII).

### 4. Track Chair Track-Scope Isolation
- **Steps:** Sign in as a Track Chair assigned to **one** AICIC track → open `/workspace/chair`.
  - Confirm only submissions in the assigned track appear and are actionable; submissions in other tracks cannot be screened or recommended.
- **Evidence to capture:** Assigned track name + confirmation that other tracks are excluded/blocked.

### 5. Scoped CSV Export, Scopus Panel & Admin AJIC Catalogue Binding
- **Steps:**
  - Open **Admin → Scopus Readiness**: confirm **Independent Evaluation Notice** (non-guarantee wording) is visible and `[TEST]` records are excluded from production counts.
  - Open **Admin → Editions & Catalogue**: confirm `AJIC Volume 1, Issue 1 — October 2026` is published, Publish Edition stays disabled until `publishReady`, and no invented articles exist.
  - Open **Admin → Reports & Audit** → click **Export CSV**: verify downloaded CSV columns are scoped to the role and contain no raw secrets or unmasked failures.
- **Evidence to capture:** Confirmation of Scopus notice, Catalogue/Editions view, and CSV header/row scope check.

### 6. Test Data Cleanup
- **Steps:** Remove/archive any `[TEST]` role assignments or test submissions created during walkthrough so production remains clean.

---

## Part C — Resend Domain & Email Retest Verification

1. **Check current Resend domain status (`resend.com/domains`) for `abbacomms.com`:**
   - Resend was already reported **Verified** and the Supabase Send Email hook is live.
   - **Do NOT delete any Cloudflare DNS record** unless you first re-check Resend and confirm DKIM actually shows **Pending** or **Failed** with a placeholder TXT record still present beside the valid key. *(Do not post any DKIM value or secret on GitHub.)*
2. **Confirm `EMAIL_FROM` in Vercel** is set to the exact value:  
   `AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>` (already updated & redeployed).
3. **Post-Rate-Limit Email & Receipt Retests:**
   - Trigger a fresh **Forgot Password** email → confirm sender is `AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>`, branded ASP template renders cleanly with zero Supabase branding, and the callback reset link completes.
   - Test remaining auth flows (Sign-up confirmation / Change email where applicable).
   - Open **Admin → Reports & Audit** → click **Retry** on failed/queued `submission_received` outbox rows → confirm status updates to **`sent`** and receipt arrives in inbox.
- **Evidence to capture:** Confirmation of Resend `Verified` status, password-reset sender/link retest, remaining auth flow results, and outbox rows transitioning to `sent` (no email addresses, DKIM values, or secrets posted publicly).

---

## Part D — Quick Phone Check (Closes Auth Conditional Pass)
- Open `https://scholarly.abbacomms.com/auth/sign-in` on your phone and confirm both researcher faces are clearly visible in the top photo header, the overlapping Sign-In card has generous space, and the Support button does not cover the footer links.
