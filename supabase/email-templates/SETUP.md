# Branded Authentication Emails — Owner Setup Guide (Supabase + Resend)

This guide configures **AbbaComms Scholarly Portal (ASP)** branded authentication emails with:

- **Sender name:** `AbbaComms Scholarly Portal (ASP)`
- **Sender email:** `noreply@abbacomms.com`
- **Visual identity:** Navy (`#00275d`), Green CTA (`#007a2b`), Gold accent (`#c89b3c`), AbbaComms logo (`https://scholarly.abbacomms.com/abbacomms.jpeg`), 1-hour single-use expiry notice, ignore-if-not-you security notice, Portal Support Desk contact, plain-text fallback, and **zero Supabase branding**.
- **Link domain:** `https://scholarly.abbacomms.com/auth/callback?token_hash=...&type=...` (works across desktop & mobile devices and never displays a `supabase.co` domain in the email).

> **Security reminder:** Never commit or post API keys, SMTP passwords, or webhook secrets in GitHub issues or pull requests.

---

## Prerequisite 1 — Verify `abbacomms.com` DKIM / SPF / DMARC in Resend & Cloudflare

1. Sign in to **Resend Dashboard → Domains → `abbacomms.com`**.
2. Confirm all DNS records (DKIM `TXT`, SPF `TXT`/`MX`, and DMARC `TXT`) are added in **Cloudflare DNS** (proxy **OFF / DNS only**) and show **Verified** (green) in Resend.
3. In **Resend Dashboard → API Keys**, confirm you have a sending API key with **Sending access** scoped to `abbacomms.com` (starts with `re_...`).

## Prerequisite 2 — Confirm Supabase Auth URL Configuration

1. Open **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to:
   ```text
   https://scholarly.abbacomms.com
   ```
3. Under **Redirect URLs**, ensure these are listed:
   - `https://scholarly.abbacomms.com/auth/callback`
   - `https://scholarly.abbacomms.com/auth/reset-password`
   - `https://scholarly.abbacomms.com/workspace/**`
   - `https://scholarly.abbacomms.com/account`
4. Click **Save**.

---

## Option A — Supabase Custom SMTP via Resend + 5 Branded Dashboard Templates

### Step A1: Enable Custom SMTP in Supabase Dashboard
1. Open **Supabase Dashboard → Project Settings → Authentication → SMTP Settings** (or **Authentication → Notifications → SMTP Settings** depending on dashboard layout).
2. Toggle **Enable Custom SMTP** to **ON**.
3. Enter the exact settings:
   - **Sender email:** `noreply@abbacomms.com`
   - **Sender name:** `AbbaComms Scholarly Portal (ASP)`
   - **Host:** `smtp.resend.com`
   - **Port number:** `465` (SSL/TLS) *(or `587` with STARTTLS)*
   - **Minimum interval per user:** `60` seconds
   - **Username:** `resend`
   - **Password:** *(paste your Resend API key `re_...`)*
4. Click **Save**.

### Step A2: Paste All 5 Branded HTML Templates in Supabase Dashboard
Open **Supabase Dashboard → Authentication → Email Templates** and update all 5 tabs below, clicking **Save** after each:

| Supabase Template Tab | Subject Heading | HTML File in Repo | Plain-Text Reference |
| :--- | :--- | :--- | :--- |
| **Confirm signup** | `Confirm your email — AbbaComms Scholarly Portal (ASP)` | `supabase/email-templates/confirm-signup.html` | `supabase/email-templates/confirm-signup.txt` |
| **Reset password** | `Reset your password — AbbaComms Scholarly Portal (ASP)` | `supabase/email-templates/reset-password.html` | `supabase/email-templates/reset-password.txt` |
| **Magic Link** | `Your sign-in link — AbbaComms Scholarly Portal (ASP)` | `supabase/email-templates/magic-link.html` | `supabase/email-templates/magic-link.txt` |
| **Invite user** | `You're invited to AbbaComms Scholarly Portal (ASP)` | `supabase/email-templates/invite-user.html` | `supabase/email-templates/invite-user.txt` |
| **Change email address** | `Confirm your new email address — AbbaComms Scholarly Portal (ASP)` | `supabase/email-templates/change-email.html` | `supabase/email-templates/change-email.txt` |

---

## Option B — Full Multipart HTML + Plain-Text Fallback via Supabase Send Email Hook

If you want Resend to send **both** the branded HTML and the handcrafted plain-text fallback (`multipart/alternative`) automatically from code without maintaining dashboard templates manually:

1. In **Supabase Dashboard → Authentication → Hooks (Beta) → Send Email Hook**:
   - Enable the hook as **HTTP**.
   - **URL:** `https://scholarly.abbacomms.com/api/auth/send-email`
   - Click **Generate secret** and copy the generated secret (`v1,whsec_...`).
2. In **Vercel Dashboard → Project Settings → Environment Variables** (Production & Preview):
   - Set `SEND_EMAIL_HOOK_SECRET` = *(the generated `v1,whsec_...` secret)*
   - Confirm `RESEND_API_KEY` = *(your Resend sending API key)*
   - Confirm `EMAIL_FROM` = `AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>`
   - Confirm `NEXT_PUBLIC_SITE_URL` = `https://scholarly.abbacomms.com`
3. Redeploy on Vercel (so the new env var is live), then click **Save** on the Supabase Send Email Hook.

> Both Option A and Option B use the exact same `/auth/callback?token_hash=...&type=...` flow verified in `app/auth/callback/route.ts`.

---

## Real-Inbox Verification Checklist (All 5 Email Flows)

After completing Option A (or Option B), test each flow to a real mailbox and confirm:

1. **Confirm email:** Register a test account on `/auth/sign-up`.
2. **Reset password:** Request reset on `/auth/forgot-password`.
3. **Invite user:** Send an invite via **Supabase Dashboard → Authentication → Users → Invite user** (or Admin People & Roles invite).
4. **Magic link:** Trigger a magic link sign-in via Supabase Dashboard or Auth API.
5. **Change email:** Trigger an email change on a test account.

For each received email, verify:
- [ ] **From header:** `AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>`
- [ ] **Auth headers (Show original):** `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`
- [ ] **Visuals:** AbbaComms logo visible, Navy header, Gold bar, Green CTA button, readable on mobile & desktop
- [ ] **Content:** Expiry (`1 hour`, single-use), ignore-if-not-you notice, Portal Support Desk contact, `Abba Communications & Innovation Limited` footer
- [ ] **Zero Supabase branding:** No `Supabase Auth`, no `Powered by Supabase`, no `supabase.co` link
- [ ] **Action works:** Clicking the button redirects to `https://scholarly.abbacomms.com/auth/callback` and completes the flow cleanly.
