# Authentication

Owner: Wyne. Design: "Sign in & accounts" section (A1–A10) of the ECO design canvas.

## How it works

```
Browser ──(form)──▶ Next.js Server Action ──▶ Supabase Auth ──▶ session cookie (sb-…)
   │                                                     │
   │  src/proxy.ts: refreshes the cookie on every page,   │  emails link back to
   │  sends guests from /checkout, /account, /admin      │  /{locale}/auth/confirm
   │  to /sign-in?next=…                                  ▼
   └──(Bearer access token)──▶ NestJS AuthGuard ──▶ verify JWT (JWKS) ──▶ User row + role
```

- **Sign-in UI and sessions:** Supabase Auth, called from Server Actions in
  `apps/web/src/lib/auth/actions.ts`. The session lives in cookies (`@supabase/ssr`).
- **API:** `AuthGuard` verifies the access token against Supabase's JWKS, then
  `UsersService.resolveFromClaims` creates our `User` row on the first call and keeps
  email/phone in step. **Roles come from our `User` table only**, never from the token.
- `@Public()` routes still read a valid token if one is sent (optional auth), so the cart can
  tell a guest from a signed-in user. A bad token on a public route is ignored.
- **Return-to-action:** protected pages redirect to `/sign-in?next=<path>`. Checkout adds
  `reason=checkout`, which turns the sign-in page into the A2 checkout gate.
  `safeNextPath()` only accepts same-site paths.

## Status

| Slice               | Screens            | Status                                       |
| ------------------- | ------------------ | -------------------------------------------- |
| 1. Email + password | A1, A3, A4, A7, A8 | Built                                        |
| 2. Guest bag merge  | A2 bag summary, A9 | Built (see ARCHITECTURE.md, Catalog and bag) |
| 3. Google           | A1/A2/A3 buttons   | Needs Google OAuth client                    |
| 4. Phone SMS code   | A5, A6             | Needs SMS provider (Twilio, paid)            |
| 5. Apple            | A1/A2/A3 buttons   | Needs Apple Developer Program (USD 99/yr)    |
| 6. Arabic review    | A10 + all strings  | Needs a fluent speaker                       |

## Supabase setup (once per project)

1. **API keys** (Project Settings → API Keys)
   - `apps/web/.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
     `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
   - `apps/api/.env`: `SUPABASE_URL` (same project URL)
2. **JWT signing keys** (Project Settings → JWT Keys): the project must use **asymmetric
   signing keys** (ECC/RSA). The API verifies tokens with the public JWKS at
   `/auth/v1/.well-known/jwks.json`. On a project still on the legacy HS256 secret, that list is
   empty and every API call returns 401. Fix: migrate to the new signing keys there.
3. **URL configuration** (Authentication → URL Configuration)
   - Site URL: `http://localhost:3000` (later the real domain)
   - Redirect URLs: `http://localhost:3000/**` and, later, `https://<domain>/**`
4. **Email provider** (Authentication → Sign In / Providers → Email)
   - Confirm email: **on**
   - Minimum password length: **8**; Password requirements: **Letters and digits**
     (must match `passwordChecks()` in `apps/web/src/lib/auth/validation.ts`)
   - Secure email change: on
5. **Email templates** (Authentication → Emails). Use links that work on any device:
   - Confirm signup:
     `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Confirm your email</a>`
   - Reset password:
     `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>`

   `RedirectTo` is always `…/{locale}/auth/confirm?next=…`, so appending with `&` is correct.
   With Supabase's default templates the links still work, but only in the same browser.

6. **SMTP** (Authentication → Emails → SMTP Settings): Supabase's built-in email only sends to
   members of the Supabase project team and has a very low hourly limit. Fine for us two while
   developing; set up a real SMTP provider before anyone else signs up.

## Google sign-in

Flow: button → Server Action `signInWithGoogle` → Supabase returns Google's consent URL and
saves the PKCE code verifier in a cookie → Google → Supabase → `/{locale}/auth/confirm?code=…&flow=oauth`
→ session cookie → back to `next`. Cancelled or failed → `/sign-in?error=oauth` (keeps `next`).

Setup (once):

1. **Google Cloud Console → Google Auth Platform** (new project, e.g. "ECO")
   - Branding: app name "ECO", support email
   - Audience: External; while testing, add yourselves as test users
   - Data access: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   - Clients → Create client → **Web application**
     - Authorized JavaScript origins: `http://localhost:3000`
     - Authorized redirect URIs: the **Callback URL** shown on Supabase's Google provider page
       (`https://<project-ref>.supabase.co/auth/v1/callback`)
   - Copy the Client ID and Client secret
2. **Supabase → Authentication → Sign In / Providers → Google**: enable, paste Client ID and
   secret, save.
3. **Supabase → Authentication → URL Configuration**: `http://localhost:3000/**` must be in
   Redirect URLs (already there from the email setup).
4. `apps/web/.env.local`: `NEXT_PUBLIC_AUTH_GOOGLE=true`, then restart `pnpm dev`.

Notes:

- Before launch, replace the text-only button with Google's official "G" mark
  (Google sign-in branding guidelines), and add the production origin in Google Cloud.
- If a password account already uses the same verified email, Supabase links the Google
  identity to that same user, so there is still one `User` row.
- Without a custom domain, Google's consent screen shows `<project-ref>.supabase.co`.

## Phone sign-in (SMS code)

Screen: `/{locale}/sign-in/phone` (A5 number → A6 code on one page; the number never goes in
the URL). Server Action `phoneSignIn` with intents `send` / `resend` / `verify`.
Numbers are validated and normalised to E.164 with `libphonenumber-js` (any country; UAE first).
New numbers get an account automatically. Phone-only accounts have no email.

Setup:

1. **Supabase → Authentication → Sign In / Providers → Phone**: enable, pick an SMS provider
   (Twilio, Twilio Verify, MessageBird, Vonage or Textlocal) and fill in its credentials.
2. **Testing without paying for SMS**: on the same page, add test numbers with fixed codes
   (e.g. `971500000001=123456`). Supabase accepts the fixed code for those numbers and sends
   no SMS. Remove them before launch.
3. `apps/web/.env.local`: `NEXT_PUBLIC_AUTH_PHONE=true`, restart `pnpm dev`.

Before launch (SMS costs real money and attracts "SMS pumping" fraud):

- Turn on CAPTCHA (Supabase → Authentication → Attack Protection) and add the widget to the
  phone form.
- Lower the SMS rate limits (Authentication → Rate Limits) and, with the SMS provider, allow only
  the countries ECO sells to.
- Check each country's sender-ID / SMS registration rules (the UAE, for example, usually needs a registered sender ID).

## Database

`User.email` is now optional and `User` gained `phone`, `fullName`, `marketingOptIn`
(phone-only accounts have no email). After pulling:

```bash
pnpm db:up
pnpm db:migrate        # name it e.g. "auth_user_profile"
```

There were no migrations in the repo yet, so this creates the first one. Commit the
`apps/api/prisma/migrations` folder.

## Manual test checklist

- [ ] Guest opens `/en/checkout` → lands on "Sign in to check out" with `next=/checkout`.
- [ ] Create account → "Check your email" → email link → back at `/en/checkout`, signed in.
- [ ] `GET /api/users/me` with the access token returns the profile; a `User` row exists with
      `fullName` and `marketingOptIn` from the form.
- [ ] Wrong password → one generic message (no "no such email").
- [ ] Unconfirmed account signs in → sent to "Check your email"; Resend waits 60 s.
- [ ] Forgot password → same message for a real and a made-up email.
- [ ] Reset link → new password → `/account`; "sign out other devices" logs out a second browser.
- [ ] Reset link used twice → "This link has expired or was already used."
- [ ] `/en/sign-in?next=https://evil.example` → after sign-in you stay on ECO.
- [ ] Signed-in user opening `/en/sign-in` is sent home.
- [ ] Everything above in `/ar/…`: layout mirrors, emails/passwords stay left-to-right.
