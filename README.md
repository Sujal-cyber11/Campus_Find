# CampusFind

Lost-and-found web application built for ADGIPS students.

**Live site:** https://adgips-campus-find.vercel.app/

> CampusFind is an independent student project. It is not operated, endorsed or officially supported by ADGIPS.

## Problem

Lost and found items on campus are typically reported across scattered group chats with no structured search, no privacy protection for ID cards or wallets, and no safe way to verify ownership before handing an item back.

## Solution

CampusFind gives students a single searchable directory for lost and found reports while keeping private verification clues, ID/wallet photos, and handover instructions hidden behind database Row Level Security (RLS).

## Features

- **Public Browse & Search:** Visitors browse and filter active lost/found listings by text query, category, campus zone, and incident date without logging in (`/browse`, `/reports/[id]`).
- **Privacy-First Reporting & Uploads:** Authenticated students post lost or found reports (`/reports/new`) via camera capture or gallery upload (`src/lib/uploads/compress-client.ts` compresses photos in the browser before upload). The server still validates (`<= 4 MB`, MIME + magic-byte checks), re-encodes with `sharp` to apply EXIF orientation and strip metadata, and stores files under server-generated UUID paths. `id_card` and `wallet_cards` photos go to a private storage bucket accessible only via short-lived owner/admin signed URLs.
- **Optional Gemini AI Assistance:**
  - *Suggest from photo* (`/api/gemini/describe`, 8s timeout) and *Improve my description* (`/api/gemini/improve`, 6s timeout) require manual review and clicking **Apply** before filling form fields.
  - ID card and wallet photos are blocked from being sent to Gemini.
- **Automated Matching Engine:** Deterministic weighted scoring (category `35%`, description Jaccard `30%`, location `20%`, 14-day date decay `15%`) plus optional batched top-5 Gemini semantic similarity within a 7-second total budget.
- **Ownership Claims & Handover:** Claimants submit private proof of ownership (`claims`), withdraw pending claims, and see `handover_note_snapshot` only after the finder accepts their claim. Finders review claims via `review_claim_by_owner` and confirm pickup via `resolve_report_by_owner`.
- **Notifications, Flags & Moderation:** In-app alerts (`/notifications`), user summary (`/dashboard`), community problem flags, and an admin console (`/admin`) backed by `SECURITY DEFINER` RPCs and `audit_log`.

## Tech Stack

- **Framework:** Next.js `16.5.1` (App Router, Turbopack, `cacheComponents`), React `19.3.1`, TypeScript (`strict`)
- **Styling:** Tailwind CSS `4.3.3`
- **Backend / Database / Auth / Storage:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`)
- **Validation:** Zod `4.6.7`
- **AI:** Google Gemini via `@google/genai` `3.8.0` (server-only)
- **Testing:** Vitest `4.1.12`
- **Hosting:** Vercel

## Gemini Usage & Safeguards

- All Gemini code lives in `src/lib/gemini/` with `import "server-only"`.
- Configured via `GEMINI_MODEL` (target `gemini-3.5-flash-lite`, default minimal thinking unchanged) and optional `GEMINI_FALLBACK_MODEL` on HTTP `429`/`503` (single shot, `retryOptions: { attempts: 1 }`).
- Enforces Postgres-backed rate limits (`15/hr` per user, `14/min` and `450/day` per model).
- User text is sanitized (`<` / `>` replaced) and wrapped inside `<user_data>...</user_data>` tags; responses request `application/json` with schema constraints, strict Zod `.strip()` parsing, clamped lengths, and out-of-range/unknown ID rejection.
- If Gemini is unconfigured, throttled, or times out, reporting and deterministic matching continue working normally.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in values.
3. Verify environment variable names are set:
   ```bash
   npm run check-env
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Verification commands:
   ```bash
   npm run typecheck   # npx tsc --noEmit
   npm run lint        # eslint
   npm test            # vitest run
   npm run build       # next build
   ```

## Environment Variables

Names only (never commit real keys; `.env*` files except `.env.example` are gitignored):

- **Public (bundled for client):**
  - `NEXT_PUBLIC_SUPABASE_URL` — Base Supabase API URL (`https://<project-ref>.supabase.co`, without `/rest/v1/`)
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key
  - `NEXT_PUBLIC_SITE_URL` — Public site URL (`http://localhost:3000` locally, `https://...vercel.app` in production)
- **Server-only (never `NEXT_PUBLIC_`):**
  - `SUPABASE_SECRET_KEY` — Supabase secret (`service_role`) key
  - `GEMINI_API_KEY` — Optional Gemini API key
  - `GEMINI_MODEL` — Optional primary Gemini model name (e.g. `gemini-3.5-flash-lite`)
  - `GEMINI_FALLBACK_MODEL` — Optional fallback Gemini model name

## Supabase Migration Order

Run the SQL scripts in Supabase SQL Editor in exact numeric order:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_functions_core.sql`
3. `supabase/migrations/0003_functions_rpcs.sql`
4. `supabase/migrations/0004_functions_admin.sql`
5. `supabase/migrations/0005_rls.sql`
6. `supabase/migrations/0006_storage.sql`
7. `supabase/migrations/0007_handover_method.sql`
8. `supabase/migrations/0008_oauth_display_name.sql`
9. `supabase/migrations/0009_browse_indexes.sql`

To verify RLS and trigger isolation in Supabase (wrapped in `BEGIN ... ROLLBACK`), run:
- `supabase/tests/rls_isolation.sql`

To promote an account to admin manually in Supabase SQL Editor:
```sql
UPDATE public.profiles SET role = 'admin' WHERE id = '<user-uuid>';
```

## Deploy to Vercel

1. Import the GitHub repository into Vercel (`Framework Preset: Next.js`, `Production Branch: main`).
2. Add all required environment variables in **Project Settings → Environment Variables** (`NEXT_PUBLIC_*` marked as **Config**, server secrets without `NEXT_PUBLIC_` kept **Sensitive**).
3. Deploy, copy the live `https://...vercel.app` domain, update `NEXT_PUBLIC_SITE_URL` if needed, and **Redeploy** so `NEXT_PUBLIC_*` variables are baked into the build.
4. Set the **Site URL** and **Redirect URLs** in **Supabase Dashboard → Authentication → URL Configuration** to match your Vercel URL (include `https://<your-domain>/auth/callback`).

## Google-Only Sign-In Setup (Supabase)

CampusFind uses **Google-only authentication** (Supabase Auth PKCE OAuth), with `/login` as the single sign-in entry point.

To use this auth setup, the Supabase Email provider must be disabled (Authentication > Providers > Email).

1. In Google Cloud Console, create an OAuth 2.0 Web Client ID for your Supabase callback URL (`https://<your-project-ref>.supabase.co/auth/v1/callback`).
2. In **Supabase Dashboard → Authentication → Sign In / Providers → Google**, paste the **Client ID** and **Client Secret** directly in Supabase Dashboard (never put Google OAuth client secrets into `.env*`, Vercel, or Git).
3. Disable the **Email** provider under Supabase Authentication Providers (`Authentication > Providers > Email`).
4. Confirm `https://<your-domain>/auth/callback` (and `http://localhost:3000/auth/callback` for local dev) is listed in Supabase **Authentication → URL Configuration → Redirect URLs**.

## Keeping the Project Alive

- **Health endpoint (`/api/health`):** Runs an uncached `GET`-only query selecting a single `id` from `public_reports_v` (`limit 1`, 5-second timeout) using the publishable key so Supabase Postgres stays active and uptime can be probed safely (`Cache-Control: no-store`).
- **Two independent daily schedulers:**
  1. **Vercel Cron** (`vercel.json`) calls `/api/health` daily at `03:00 UTC` (`0 3 * * *`).
  2. **GitHub Actions** (`.github/workflows/keepalive.yml`) runs a backup curl check daily at `21:30 UTC` (`30 21 * * *`) or manually via `workflow_dispatch`.
- **Manual GitHub setup:** Set the repository variable `SITE_URL` in GitHub: **Settings > Secrets and variables > Actions > Variables** (set to your live deployment URL without secrets).

## Known Limitations (Honest Scope Notes)

- **CSP is currently Report-Only (`Content-Security-Policy-Report-Only`):** Set statically in `next.config.ts` with `'unsafe-inline'` in `script-src` to preserve `cacheComponents` prerendering; console violation checks come before enforcement.
- **Live paths tested manually only:** Automated Vitest tests (`tests/unit/*`) mock Supabase and Gemini clients. End-to-end flows against hosted Supabase, Postgres RLS/RPCs, Vercel runtime, and live Gemini API responses are verified manually rather than in automated CI integration tests.
