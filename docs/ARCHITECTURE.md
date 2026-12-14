# CampusFind Architecture & Security Design

CampusFind is a lost-and-found web application for ADGIPS students built with Next.js (App Router, strict TypeScript), Tailwind CSS, Supabase (Postgres, Auth, Storage), `@google/genai`, Zod, and Vitest, deployed on Vercel.

## 1. Folder Structure

```text
campus-find/
├── docs/
│   └── ARCHITECTURE.md
├── src/
│   ├── app/
│   │   ├── (public)/              # /, /browse, /reports/[id], /login, /privacy, /terms
│   │   ├── (protected)/           # /reports/new, /dashboard, /notifications
│   │   ├── (admin)/               # /admin, /admin/flags, /admin/users
│   │   ├── api/                   # /api/uploads, /api/gemini/*, /api/health
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── components/
│   │   ├── ui/                    # Reusable accessible primitives
│   │   ├── layout/                # Header, nav, empty/loading/error states
│   │   ├── reports/               # Report card, search filters, report form
│   │   ├── claims/                # Claim modal/form, handover display
│   │   ├── notifications/         # Notification bell & list
│   │   └── admin/                 # Moderation queue, audit & user tables
│   └── lib/
│       ├── supabase/              # server.ts, client.ts, middleware.ts, admin.ts (service-role)
│       ├── auth/                  # session.ts, actions.ts, guards.ts
│       ├── reports/               # queries.ts, actions.ts, validation.ts, locations.ts
│       ├── claims/                # actions.ts, queries.ts, validation.ts
│       ├── matching/              # engine.ts, scoring.ts, signals.ts
│       ├── gemini/                # client.ts, prompts.ts, schemas.ts, describe.ts, improve.ts, compare.ts
│       ├── notifications/         # service.ts, queries.ts
│       ├── admin/                 # actions.ts, queries.ts, audit.ts
│       ├── uploads/               # validate.ts, magic-bytes.ts, storage.ts
│       └── rate-limit/            # limiter.ts, rules.ts
├── supabase/
│   └── migrations/                # 0001_init.sql .. 000N_*.sql
└── tests/
    ├── unit/                      # matching, validation, magic-bytes, gemini schemas
    └── integration/               # auth guards, rate-limit, RLS smoke specs
```

## 2. Database Schema

### Fixed Campus Locations (`location_code`)
`main_gate`, `block_1_admin`, `block_2_cse`, `block_3_ece`, `block_4_it`, `block_5_mech`, `central_library`, `canteen`, `auditorium`, `computer_labs`, `parking_area`, `sports_ground`, `other` (requires `location_detail` <= 120 chars).

### Sensitive Photo Categories
`id_card`, `wallet_cards` store photos in the private bucket (`has_private_photo = true`, `public_photo_path = NULL`). Non-sensitive categories (`electronics`, `keys`, `books_notes`, `accessories`, `clothing`, `other`) store photos in the public bucket.

| Table | Key Columns (Type, Constraints, Defaults) | Foreign Keys (`ON DELETE`) & Constraints | Indexes |
|---|---|---|---|
| `profiles` | `id uuid PK`, `display_name text NOT NULL CHECK (len 2..60)`, `role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin'))`, `account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','suspended'))`, `created_at timestamptz NOT NULL DEFAULT now()` | `id -> auth.users(id) ON DELETE CASCADE` | `idx_profiles_role` (`role`) |
| `reports` | `id uuid PK DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`, `type text NOT NULL CHECK (type IN ('lost','found'))`, `category text NOT NULL CHECK (category IN (...8 categories...))`, `title text NOT NULL CHECK (len 3..100)`, `description text NOT NULL CHECK (len 10..1000)`, `location_code text NOT NULL CHECK (...)`, `location_detail text CHECK (len <= 120)`, `incident_date date NOT NULL`, `status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','matched','claim_pending','resolved','expired','rejected'))`, `public_photo_path text`, `has_private_photo boolean NOT NULL DEFAULT false`, `search_vec tsvector GENERATED ALWAYS AS (...) STORED`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()` | `user_id -> profiles(id) ON DELETE CASCADE`; `CHECK (location_code <> 'other' OR location_detail IS NOT NULL)` | `idx_reports_search_gin` (`GIN(search_vec)`), `idx_reports_browse` (`status, type, category, created_at DESC`), `idx_reports_user` (`user_id`), partial indexes `idx_reports_public_type_recent`, `idx_reports_public_location`, `idx_reports_public_incident_date`, `idx_reports_expire_match_status_created` (`0009`) |
| `report_private_details` | `report_id uuid PK`, `private_photo_path text`, `private_notes text CHECK (len <= 1000)`, `handover_note text CHECK (len <= 500)`, `created_at timestamptz NOT NULL DEFAULT now()` | `report_id -> reports(id) ON DELETE CASCADE` | PK index |
| `claims` | `id uuid PK DEFAULT gen_random_uuid()`, `report_id uuid NOT NULL`, `claimant_id uuid NOT NULL`, `evidence_text text NOT NULL CHECK (len 15..1000)`, `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','withdrawn'))`, `handover_note_snapshot text`, `reviewer_note text CHECK (len <= 300)`, `created_at timestamptz NOT NULL DEFAULT now()`, `reviewed_at timestamptz` | `report_id -> reports(id) ON DELETE CASCADE`, `claimant_id -> profiles(id) ON DELETE CASCADE`; `UNIQUE (report_id, claimant_id)` | `idx_claims_report` (`report_id, status`), `idx_claims_claimant` (`claimant_id`), `uq_claims_one_accepted` (`UNIQUE (report_id) WHERE status = 'accepted'`) |
| `matches` | `id uuid PK DEFAULT gen_random_uuid()`, `lost_report_id uuid NOT NULL`, `found_report_id uuid NOT NULL`, `score integer NOT NULL CHECK (score BETWEEN 0 AND 100)`, `confidence text NOT NULL CHECK (confidence IN ('high','possible','low'))`, `signal_breakdown jsonb NOT NULL`, `used_gemini boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL DEFAULT now()` | `lost_report_id -> reports(id) ON DELETE CASCADE`, `found_report_id -> reports(id) ON DELETE CASCADE`; `UNIQUE (lost_report_id, found_report_id)`; `CHECK (lost_report_id <> found_report_id)` | `idx_matches_lost` (`lost_report_id, score DESC`), `idx_matches_found` (`found_report_id, score DESC`) |
| `notifications` | `id uuid PK DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`, `kind text NOT NULL CHECK (kind IN ('match_found','claim_received','claim_accepted','claim_rejected','report_moderated'))`, `title text NOT NULL CHECK (len <= 120)`, `body text NOT NULL CHECK (len <= 300)`, `link_path text`, `is_read boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL DEFAULT now()` | `user_id -> profiles(id) ON DELETE CASCADE` | `idx_notifications_user` (`user_id, is_read, created_at DESC`) |
| `flags` | `id uuid PK DEFAULT gen_random_uuid()`, `report_id uuid NOT NULL`, `reporter_id uuid NOT NULL`, `reason text NOT NULL CHECK (reason IN ('spam','inappropriate','personal_info','fake','other'))`, `details text CHECK (len <= 500)`, `status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','actioned'))`, `resolved_by uuid`, `created_at timestamptz NOT NULL DEFAULT now()` | `report_id -> reports(id) ON DELETE CASCADE`, `reporter_id -> profiles(id) ON DELETE CASCADE`, `resolved_by -> profiles(id) ON DELETE SET NULL`; `UNIQUE (report_id, reporter_id)` | `idx_flags_status` (`status, created_at DESC`) |
| `rate_limits` | `key text PK`, `count integer NOT NULL CHECK (count >= 0)`, `window_start timestamptz NOT NULL` | None | `idx_rate_limits_window` (`window_start`) |
| `audit_log` | `id uuid PK DEFAULT gen_random_uuid()`, `actor_id uuid`, `action text NOT NULL CHECK (len <= 80)`, `target_type text NOT NULL CHECK (len <= 40)`, `target_id uuid`, `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`, `created_at timestamptz NOT NULL DEFAULT now()` | `actor_id -> profiles(id) ON DELETE SET NULL` | `idx_audit_created` (`created_at DESC`) |

**Profile creation:** `AFTER INSERT ON auth.users` trigger `public.handle_new_user()` (`SECURITY DEFINER`, `SET search_path = ''`, fully qualified names) inserts `(id, coalesce(left(raw_user_meta_data->>'display_name', 60), 'Student'), 'user', 'active')` into `public.profiles`. Admin promotion occurs strictly via manual SQL in Supabase Dashboard (`UPDATE public.profiles SET role = 'admin' WHERE id = '...';`).

## 3. RLS Policy Matrix

All tables have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` (deny by default). `public.is_admin()` is a `SECURITY DEFINER`, `STABLE` function (`SET search_path = ''`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`) querying `public.profiles` for `role = 'admin' AND account_status = 'active'`—avoiding an inline `profiles` subquery that would cause infinite RLS recursion.

| Table | Role | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|---|
| `profiles` | `anon` | Deny | Deny | Deny | Deny |
| `profiles` | `owner` | `id = auth.uid()` | Trigger only | `id = auth.uid()` (display_name only) | Deny |
| `profiles` | `other` | Deny | Deny | Deny | Deny |
| `profiles` | `admin` | All | Trigger only | All | Deny |
| `reports` | `anon` | Public cols on `status IN ('active','matched','claim_pending','resolved') AND created_at >= now() - interval '60 days'` | Deny | Deny | Deny |
| `reports` | `owner` | Own rows | `user_id = auth.uid()` & `account_status = 'active'` & `status = 'active'` & (`public_photo_path IS NULL OR public_photo_path LIKE auth.uid()::text \|\| '/%'`) | `user_id = auth.uid()` (content fields only) | `user_id = auth.uid()` |
| `reports` | `other` | Same as `anon` | Deny | Deny | Deny |
| `reports` | `admin` | All | Deny | All (incl. moderation status) | All |
| `report_private_details` | `anon` / `other` | Deny | Deny | Deny | Deny |
| `report_private_details` | `owner` | Report `user_id = auth.uid()` | Report `user_id = auth.uid()` & (`private_photo_path IS NULL OR private_photo_path LIKE auth.uid()::text \|\| '/%'`) | Report `user_id = auth.uid()` | Cascade only |
| `report_private_details` | `admin` | All | Deny | All | All |
| `claims` | `anon` | Deny | Deny | Deny | Deny |
| `claims` | `claimant` | `claimant_id = auth.uid()` (finder context via `SECURITY DEFINER` RPC on `accepted`) | `claimant_id = auth.uid()` & `account_status = 'active'` & `status = 'pending'` & `handover_note_snapshot IS NULL` & `reviewed_at IS NULL` & non-owner & report `found` & active | `claimant_id = auth.uid()` (via `withdrawClaimAction` only) | Deny |
| `claims` | `report_owner` | Claims on own report (`get_claims_for_owned_report` RPC: claimant `display_name` only, no email) | Deny | Review (`pending -> accepted/rejected`) via `reviewClaimAction` | Deny |
| `claims` | `other` | Deny | Deny | Deny | Deny |
| `claims` | `admin` | All | Deny | All | All |
| `matches` | `anon` / `other` | Deny | Deny | Deny | Deny |
| `matches` | `owner` | Lost or found report owner (counterpart joined via `public_reports_v` public cols only) | Server-only (`service_role`) | Deny | Cascade only |
| `matches` | `admin` | All | Server-only | Deny | All |
| `notifications` | `anon` / `other` | Deny | Deny | Deny | Deny |
| `notifications` | `owner` | `user_id = auth.uid()` | Server-only (`service_role`) | `user_id = auth.uid()` (`is_read` only) | `user_id = auth.uid()` |
| `notifications` | `admin` | Own / All | Server-only | Own | Own |
| `flags` | `anon` / `other` | Deny | Deny | Deny | Deny |
| `flags` | `reporter` | `reporter_id = auth.uid()` | `reporter_id = auth.uid()` & `account_status = 'active'` & `status = 'open'` & `resolved_by IS NULL` & not own report | Deny | Deny |
| `flags` | `admin` | All | Deny | All (`status`, `resolved_by`) | All |
| `rate_limits` | `anon` / `auth` / `admin` | Deny | Deny (via `consume_rate_limit` RPC) | Deny (via RPC) | Deny (via RPC) |
| `audit_log` | `anon` / `owner` / `other` | Deny | Deny (inserts only via `write_audit_log` `SECURITY DEFINER`) | Deny | Deny |
| `audit_log` | `admin` | All (read-only) | Deny (inserts only via `write_audit_log` `SECURITY DEFINER`) | Deny | Deny |

**Protected Columns, Views & Functions:**
- **Account suspension & DB rate-limit triggers:** `INSERT` policies on `reports`, `claims`, and `flags` require `EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND account_status = 'active')`. `BEFORE INSERT` DB triggers also enforce hourly per-user insert caps (`reports`: 10/hr, `claims`: 10/hr, `flags`: 15/hr) so direct REST calls cannot bypass app limits.
- **Column & status locking:** Column privileges + `BEFORE UPDATE` triggers prevent non-admins from modifying `profiles.role`, `profiles.account_status`, `reports.user_id`, `reports.status`, `claims.claimant_id`, or `claims.handover_note_snapshot`.
- **Claim acceptance & handover isolation:** Accepting a claim sets `claims.status = 'accepted'`, snapshots `report_private_details.handover_note` into `claims.handover_note_snapshot`, keeps the report at `claim_pending` (never auto-resolving it), and auto-rejects other `pending` claims on that report (notifying them). Only the owner's `resolveReportAction` after handover sets `resolved`. Partial unique index `uq_claims_one_accepted` enforces at most one accepted claim per report.
- **Claimant & finder privacy RPCs:** `profiles` denies `other` reads. Finders read claims + claimant `display_name` (no email) via `public.get_claims_for_owned_report(p_report_id)` (`SECURITY DEFINER`, `SET search_path = ''`), and accepted claimants read permitted finder-side context via `public.get_accepted_claim_handover(p_claim_id)` (`SECURITY DEFINER`, `SET search_path = ''`)—never using the service-role client.
- **Public listing exposure & lazy expiry:** `REVOKE SELECT (user_id) ON public.reports FROM anon;` plus view `public.public_reports_v` (`WITH (security_invoker = true)`) selecting explicit public columns (`id, type, category, title, description, location_code, location_detail, incident_date, status, public_photo_path, has_private_photo, search_vec, created_at`) where `status IN ('active','matched','claim_pending','resolved') AND created_at >= now() - interval '60 days'`. All `SECURITY DEFINER` functions (`is_admin`, `handle_new_user`, `consume_rate_limit`, `write_audit_log`, `expire_stale_reports`, `get_claims_for_owned_report`, `get_accepted_claim_handover`) use `SET search_path = ''` with fully qualified names.

### Allowed Status Transitions (Server Actions & `SECURITY DEFINER` Only)

| Entity | From -> To | Allowed Trigger | Function / Server Action |
|---|---|---|---|
| `report` | `(new) -> active` | Owner (`active` account) | `createReportAction` (validated Zod insert) |
| `report` | `active -> matched` | System | `runMatchingForReport` (`service_role`) |
| `report` | `active \| matched -> claim_pending` | System (on first pending claim) | `submitClaimAction` + `claims` `AFTER INSERT` trigger |
| `report` | `claim_pending -> active` | System (only if zero `pending` AND zero `accepted` claims remain) | `reviewClaimAction` / `withdrawClaimAction` trigger |
| `report` | `active \| matched \| claim_pending -> resolved` | Owner (after handover) | `resolveReportAction` |
| `report` | `active \| matched -> expired` | System (lazy, `> 60 days` old) | `expire_stale_reports()` (`SECURITY DEFINER`, no cron) |
| `report` | `active \| matched \| claim_pending -> rejected` | Admin | `moderateReportAction` (`requireAdmin()`) |
| `claim` | `(new) -> pending` | Claimant (`active` account, non-owner) | `submitClaimAction` |
| `claim` | `pending -> accepted` | Found report owner or Admin | `reviewClaimAction` / `moderateClaimAction` (auto-rejects other pending claims; report stays `claim_pending`) |
| `claim` | `pending -> rejected` | Found report owner, System (auto-reject on accept), or Admin | `reviewClaimAction` / accept trigger / `moderateClaimAction` |
| `claim` | `pending -> withdrawn` | Claimant | `withdrawClaimAction` |

## 4. Storage Design

| Bucket | Public | Categories | Path Convention | Max Size & Allowed Types |
|---|---|---|---|---|
| `report-photos-public` | Yes | `electronics`, `keys`, `books_notes`, `accessories`, `clothing`, `other` | `<user_id>/<report_id>/<uuid>.<ext>` | 4 MB; `.jpg`, `.jpeg`, `.png`, `.webp` |
| `report-photos-private` | No | `id_card`, `wallet_cards` | `<user_id>/<report_id>/<uuid>.<ext>` | 4 MB; `.jpg`, `.jpeg`, `.png`, `.webp` |

- **Server-side upload validation (`src/lib/uploads/`):** Authenticated request submits `FormData` to `createReportAction`. Server checks: auth session -> active account -> category -> file size `<= 4 MB` -> extension & MIME allowlist -> magic bytes (`FF D8 FF` JPEG, `89 50 4E 47 0D 0A 1A 0A` PNG, `RIFF....WEBP` WebP) -> **EXIF/metadata stripping:** re-encode JPEG/PNG/WebP via `sharp` (`limitInputPixels: 40_000_000`, `failOn: "error"`, `.rotate()` without `.withMetadata()`, verified output `<= 4 MB`) -> generates `crypto.randomUUID()` filename -> uploads to target bucket via server client. Client filenames are discarded.
- **Signed URLs:** For `report-photos-private`, a server-only helper checks `auth.uid() === report.user_id || isAdmin`, then issues `createSignedUrl(path, 60)` (60-second TTL, `Cache-Control: no-store`). Public UI renders a generic category placeholder when `has_private_photo = true`.

## 5. Auth & Session Architecture

- **SSR Cookies (`@supabase/ssr`):** `createServerClient` in `src/lib/supabase/server.ts` reads/writes `HttpOnly`, `Secure`, `SameSite=Lax` auth cookies. Server Components and Server Actions always call `supabase.auth.getUser()` (never trusting `getSession()` alone).
- **Middleware (`src/middleware.ts`):** Refreshes auth cookies on every request, sets security headers, enforces auth redirect to `/login` for `/reports/new`, `/dashboard`, `/notifications`, `/admin*`, and redirects non-admins away from `/admin*` (defense in depth alongside server-side guards).
- **Route Protection Map (Canonical Routes):**
  - Public: `/`, `/browse?type=lost|found&q=&category=&location=&from=&sort=` (homepage search uses `GET /browse`; nav `"Lost Items"` -> `/browse?type=lost`, `"Found Items"` -> `/browse?type=found`), `/reports/[id]`, `/login`, `/privacy`, `/terms`, `/api/health` (`GET`-only uncached DB ping on `public_reports_v`)
  - Authenticated (`requireActiveUser()`): `/reports/new?type=lost|found`, `/dashboard`, `/notifications`, `/api/uploads`, `/api/gemini/*` (claims are submitted from `/reports/[id]`)
  - Admin (`requireAdmin()`): `/admin`, `/admin/flags`, `/admin/users` (calls `auth.getUser()`, queries `profiles`, enforces `role === 'admin' && account_status === 'active'`).
- **Service-role (`src/lib/supabase/admin.ts`) Allowed Call Sites:** Strictly limited to: (1) `src/lib/matching/engine.ts` (cross-user active report reads, `matches` upsert, `reports.status -> 'matched'`), (2) `src/lib/notifications/service.ts` (inserting `notifications` rows), and (3) `src/lib/admin/queries.ts` / `actions.ts` only where cross-user auth metadata cannot be served by `SECURITY DEFINER` RPCs. Never used for finder/claimant reads.
- **Authentication (Google-Only OAuth):** CampusFind uses Google-only sign-in via Supabase Auth PKCE OAuth (`/login`, `/auth/callback`). To use this auth setup, the Supabase Email provider must be disabled (Authentication > Providers > Email). Any Google account is accepted (no domain restriction), mitigated by IP rate limiting, `account_status = 'suspended'` enforcement in RLS, and admin moderation.

## 6. Gemini Module Design

All files in `src/lib/gemini/` start with `import 'server-only'`. Model name comes from `process.env.GEMINI_MODEL` (target `gemini-3.5-flash-lite`; default minimal thinking unchanged), with optional `GEMINI_FALLBACK_MODEL` on HTTP 429/503. Free-tier quotas are 15 requests/min and 500/day per model, so `guard.ts` enforces global limits (`14/60s` per model, `450/86400s` per model) plus `15/hr` per user via `consume_rate_limit`.

| File | Signature | Zod Schema (clamped & stripped) | Timeout / Limits / Fallback |
|---|---|---|---|
| `client.ts` | `getGeminiClient(): GoogleGenAI \| null` | N/A | Returns `null` if `GEMINI_API_KEY` or `GEMINI_MODEL` missing; optional `GEMINI_FALLBACK_MODEL` |
| `describe.ts` | `describeItemPhoto(buf: Uint8Array, mime: string)` | `{ titleSuggestion: <=100, description: <=400, categoryHint: enum }` | 8s timeout, 0 retries; max 4 MB; sensitive hint discarded; fallback unavailable |
| `improve.ts` | `improveDescription({ category, title, description })` | `{ improvedTitle: <=100, improvedDescription: <=600 }` | 6s timeout, 0 retries; rephrase only; fallback unavailable (keeps original text) |
| `compare.ts` | `compareReportsSemantic(source, candidates[])` | `Array<{ candidateId: uuid, similarity: 0..1 }>` (<= 5 items) | 5s timeout, 0 retries; public fields only; fallback empty map -> deterministic Jaccard |

**Prompt-Injection Defences:** User text is sanitized (`<` and `>` replaced) and wrapped inside `<user_data>...</user_data>` with system instructions declaring it untrusted data; `responseMimeType: 'application/json'` + response schema + strict Zod `.parse()` clamps strings and drops invalid scores/unknown candidate IDs; Gemini output never triggers status, role, ownership, or claim-approval changes.

## 7. Matching Engine Design

Runs server-side (`src/lib/matching/engine.ts`) immediately after report creation within a 7s total budget (skips Gemini compare if `< 3s` remain so Vercel's 10s limit is not hit):
1. Query active opposite-type reports (`lost` <-> `found`) where `user_id <> source.user_id`.
2. **Deterministic signals (0..1 each, weighted sum * 100):**
   - **Category (35%):** `1.0` exact match; `0.5` related pair (`id_card`<->`wallet_cards`, `electronics`<->`accessories`); `0.0` otherwise.
   - **Description similarity (30%):** Normalized token + title Jaccard similarity (`|A ∩ B| / |A ∪ B|`). For top 5 pre-scored candidates (`det_score >= 30`), Gemini semantic similarity (`0..1`) replaces/blends (`0.7 * gemini + 0.3 * jaccard`); if Gemini fails/times out, pure Jaccard is used.
   - **Location (20%):** `1.0` same `location_code` (excluding `other`); `0.6` adjacent zone pairs (e.g., `block_2_cse`<->`computer_labs`, `main_gate`<->`parking_area`, `canteen`<->`auditorium`); `0.4` if both `other` with overlapping normalized tokens; `0.0` otherwise.
   - **Date proximity (15%):** `max(0, 1 - abs(days_diff) / 14)`; `0.0` if `> 14` days apart.
3. **Thresholds & Deduplication:** `>= 75` = `high`, `50..74` = `possible`, `35..49` = `low`; `< 35` discarded. Stored via `INSERT ... ON CONFLICT (lost_report_id, found_report_id) DO NOTHING`.
4. **Notifications:** `high` and `possible` matches insert `notifications` (`match_found`) for both report owners without exposing private fields.

## 8. Rate-Limit Design

Postgres-backed via `rate_limits` and atomic `consume_rate_limit(p_key text, p_limit int, p_window_seconds int) RETURNS TABLE (allowed boolean, remaining int, reset_at timestamptz)` (`SECURITY DEFINER`, `SET search_path = ''`, fully qualified names), which also opportunistically purges stale rows (`window_start < now() - interval '1 day'`) on each call (no cron). DB `BEFORE INSERT` triggers backstop mutations (`reports` 10/hr, `claims` 10/hr, `flags` 15/hr) against direct REST abuse; app-level limits below protect UX, uploads, and Gemini.

| Action | Key Scope | Limit / Window | On Exceeded / RPC Error |
|---|---|---|---|
| Google OAuth Sign-In | `ip:<addr>` | 10 / 15 min | HTTP 429 + retry message / Fail-closed (503) |
| Create Report | `user:<id>` & `ip:<addr>` | 5 / 1 hr | Typed error / Fail-closed |
| Upload Photo | `user:<id>` & `ip:<addr>` | 10 / 1 hr | HTTP 429 / Fail-closed |
| Gemini Describe / Improve / Compare | `user:<id>`, `gemini:min:<model>`, `gemini:day:<model>` | 15/1 hr per user; 14/1 min & 450/day per model | Typed unavailable error / Fail-closed (app stays usable manually) |
| Submit Claim | `user:<id>` | 5 / 1 hr | Typed error / Fail-closed |
| Review Claim / Flag | `user:<id>` | 20 / 1 hr (review), 10 / 1 hr (flag) | Typed error / Fail-closed |
| Search / Browse API (if used) | `ip:<addr>` | 60 / 1 min | HTTP 429 / Fail-open for read-only browse |

## 9. Threat Model (30 Audit Categories)

| # | Category | Applicability | Concrete Mitigation & Module |
|---|---|---|---|
| 1 | Authentication Flows | Applicable | Server-side `supabase.auth.getUser()` via `@supabase/ssr`; `src/lib/auth/session.ts` |
| 2 | Authorization & RBAC | Applicable | `requireActiveUser()` / `requireAdmin()` + RLS + SQL triggers; `src/lib/auth/guards.ts` |
| 3 | IDOR / BOLA | Applicable | Session-derived `user_id`, RLS ownership checks on claims/private data; `supabase/migrations/` |
| 4 | Session Expiry & Logout | Applicable | Short-lived JWTs refreshed in `src/middleware.ts`; server `signOut()` clears cookies |
| 5 | Account Recovery / Abuse | Applicable | No custom recovery tokens; Supabase Auth + IP rate limits; `src/lib/rate-limit/` |
| 6 | Hardcoded Secrets & Env Hygiene | Applicable | `.env*` gitignored, `.env.example` placeholders only, no hardcoded keys; `.gitignore` |
| 7 | Client-Side Secret Leakage | Applicable | `import 'server-only'` on `admin.ts` & `src/lib/gemini/*`; no `NEXT_PUBLIC_` secrets |
| 8 | Sensitive Data & PII Isolation | Applicable | `report_private_details`, private bucket, no user emails/contacts exposed; `src/lib/reports/` |
| 9 | Data-in-Transit & Cookies | Applicable | HTTPS on Vercel, `HttpOnly`/`Secure`/`SameSite=Lax` cookies; `src/lib/supabase/server.ts` |
| 10 | Server-Side Input Validation | Applicable | Strict Zod allowlists & length bounds on every action/route; `src/lib/*/validation.ts` |
| 11 | SQL / Filter Injection | Applicable | Supabase parameterized queries & `tsvector`/`plainto_tsquery`; no raw SQL concat; `src/lib/reports/queries.ts` |
| 12 | Cross-Site Scripting (XSS) | Applicable | React auto-escaping only; no `dangerouslySetInnerHTML`; `src/components/` |
| 13 | CSRF / Origin Verification | Applicable | Server Actions + explicit `Origin`/`Host` check on Route Handlers; `src/app/api/*` |
| 14 | Server-Side Request Forgery (SSRF) | Applicable | No user-supplied URLs fetched; uploads accept binary `FormData` only; `src/app/api/uploads/` |
| 15 | Malicious Uploads & Path Traversal | Applicable | Size, MIME, ext, magic-byte validation + UUID filenames; `src/lib/uploads/magic-bytes.ts` |
| 16 | Supply Chain (Deps & Lockfile) | Applicable | Fixed stack, verified packages, committed `package-lock.json`, `npm audit`; `package.json` |
| 17 | AI Prompt Injection | Applicable | Quoted XML delimiters, JSON schema, Zod validation, no authority; `src/lib/gemini/` |
| 18 | AI Spend / Denial-of-Wallet | Applicable | Per-user Postgres rate limits + 4s timeout + input caps; `src/lib/rate-limit/`, `src/lib/gemini/` |
| 19 | Database RLS & Views | Applicable | Deny-by-default RLS on all 9 tables; `security_invoker = true` views; `supabase/migrations/` |
| 20 | Storage Bucket & Signed URLs | Applicable | Private bucket for sensitive categories, 60s server-gated signed URLs; `src/lib/uploads/storage.ts` |
| 21 | CORS Configuration | Applicable | Same-origin App Router; no wildcard CORS headers; `next.config.ts` |
| 22 | Security Headers & CSP | Applicable | `Content-Security-Policy-Report-Only` (static header preserving `cacheComponents`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`; `next.config.ts` |
| 23 | Rate Limiting & Anti-Abuse | Applicable | Atomic Postgres `consume_rate_limit` RPC on all mutations; `src/lib/rate-limit/` |
| 24 | Error Handling & Info Disclosure | Applicable | Generic user-facing error strings; no stack/SQL leaks; `src/lib/*/actions.ts` |
| 25 | Audit Logging | Applicable | Immutable `audit_log` for admin actions, role/status shifts, flags; `src/lib/admin/audit.ts` |
| 26 | Price Manipulation | **N/A** | No pricing, cart, or commerce exists in CampusFind |
| 27 | Negative Quantity | **N/A** | No quantities, balances, or inventory counts exist |
| 28 | Fake Payment | **N/A** | No payments, billing, or payment webhooks exist |
| 29 | Coupon Abuse | **N/A** | No promo codes, coupons, or loyalty points exist |
| 30 | WebSocket Hijacking | **N/A** | No WebSockets or persistent socket servers (SSR + standard HTTP refresh) |

## 10. Implementation Plan

| Step | Scope | Target Files | Acceptance Criteria |
|---|---|---|---|
| 1 | Architecture doc | `docs/ARCHITECTURE.md` | Schema, RLS matrix, 30-category threat model, 11-step plan committed |
| 2 | Init + UI foundation + homepage | `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/(public)/page.tsx`, `src/components/ui/*` | Next.js TS strict + Tailwind + CSP headers; accessible responsive homepage; `tsc`/`lint`/`build` pass |
| 3 | Supabase schema + RLS + auth | `supabase/migrations/*`, `src/lib/supabase/*`, `src/lib/auth/*`, `src/proxy.ts`, `/login`, `/auth/callback` | All 9 tables, triggers, RLS, Google OAuth cookie SSR auth working; protected columns locked |
| 4 | Public listings / search / detail | `src/lib/reports/queries.ts`, `src/app/(public)/browse/page.tsx`, `src/app/(public)/reports/[id]/page.tsx` | Search/filter via `tsvector`; zero private fields or sensitive photos leaked to anon |
| 5 | Reporting + uploads | `src/lib/uploads/*`, `src/lib/reports/actions.ts`, `src/app/(protected)/reports/new/page.tsx` | Magic-byte + `sharp` EXIF stripping validation, private/public routing, `id_card`/`wallet_cards` form warning & `>= 6` digit rejection, rate limit active |
| 6 | Gemini integration | `src/lib/gemini/*`, `/api/gemini/*` | Photo describe & text improve work with Zod validation, 4s timeout, graceful fallback |
| 7 | Matching engine | `src/lib/matching/*`, `src/lib/notifications/*` | Deterministic + top-5 Gemini matching runs on report create; deduped; notifies owners |
| 8 | Claims + handover | `src/lib/claims/*`, `src/components/claims/*` | Claimant submits private evidence; owner accepts/rejects; handover revealed only on accept |
| 9 | User + admin dashboards | `src/app/(protected)/dashboard/*`, `src/app/(admin)/admin/*`, `src/lib/admin/*` | User manages reports/claims/notifications; admin moderates flags/users with `audit_log` |
| 10 | Tests + security audit | `tests/unit/*`, `tests/integration/*`, `vitest.config.ts` | Unit + integration tests pass; RLS, Origin, CSP, secret-leak checks verified |
| 11 | README / SECURITY.md / final | `README.md`, `SECURITY.md`, `.env.example` | Setup docs, `SECURITY.md` (notes PNG/WebP EXIF & Supabase Auth rate limits vs DB mutation triggers), `tsc`/`lint`/`test`/`build` pass |

## 11. Feature Status Table

| Feature | Status | Notes |
|---|---|---|
| Architecture & Threat Model | Planned | Current step (`docs/ARCHITECTURE.md`) |
| Auth (Google-Only OAuth SSR) & Profiles | Planned | Step 3 / Google-only auth |
| Public Browse, Search & Report Detail | Planned | Step 4 |
| Report Creation & Validated Photo Uploads | Planned | Step 5 |
| Sensitive Category Private Bucket & Signed URLs | Planned | Step 5 |
| Gemini Photo Description & Text Improvement | Planned | Step 6 (optional, non-blocking) |
| Deterministic + Top-5 Gemini Matching Engine | Planned | Step 7 |
| Claims, Private Evidence & Handover Reveal | Planned | Step 8 |
| In-App Notifications & User Dashboard | Planned | Step 9 |
| Admin Moderation, Flags & Audit Log | Planned | Step 9 |
| Postgres Rate Limiting (`consume_rate_limit`) | Planned | Step 3 / 5 |
| Native Mobile Apps, Chat, Maps, Payments, Reputation, Chatbots, Microservices | Out of scope | Excluded per `AGENTS.md` |

## 12. Resolved Decisions & Remaining Risks

1. **Account policy (Resolved):** Google-only authentication with no domain restriction; rely on OAuth IP rate limits, `account_status = 'suspended'` RLS checks, and admin moderation.
2. **EXIF metadata stripping (Resolved):** `src/lib/uploads/sanitize.ts` re-encodes all JPEG/PNG/WebP uploads through `sharp` (`limitInputPixels: 40_000_000`, `failOn: "error"`, `.rotate()` without `.withMetadata()`) to apply EXIF orientation and remove metadata before storage.
3. **Report expiration (Resolved):** 60-day expiry enforced lazily—`public_reports_v` excludes reports older than 60 days, and `expire_stale_reports()` marks them `expired` opportunistically (no cron).
4. **Rate-limit cleanup (Resolved):** Opportunistic purge of expired rows inside `consume_rate_limit()`.
5. **Google-only auth prerequisite:** To use this auth setup, the Supabase Email provider must be disabled (Authentication > Providers > Email).

## 13. Amendments

- **Canonical Routes:** `/`, `/browse?type=lost|found&q=&category=&location=&from=&sort=`, `/reports/[id]`, `/reports/new?type=lost|found`, `/login`, `/privacy`, `/terms`, `/dashboard`, `/notifications`, `/admin`, `/admin/flags`, `/admin/users`. Nav links `"Lost Items"` -> `/browse?type=lost`, `"Found Items"` -> `/browse?type=found`; homepage search submits `GET /browse`. Legacy paths (`/lost`, `/found`, `/report`, `/register`) are disallowed.
- **Google-Only Authentication:** `/login` renders only Google sign-in via `googleSignInAction` and `/auth/callback`. To use this auth setup, the Supabase Email provider must be disabled (Authentication > Providers > Email).
- **RLS & `SECURITY DEFINER` Hardening (1–2):** `public.is_admin()` is `SECURITY DEFINER`, `STABLE`, `EXECUTE` granted to `authenticated` only (avoiding `profiles` self-query recursion). Every `SECURITY DEFINER` function sets `SET search_path = ''` with fully qualified table/function names.
- **Public View & Table Alignment (3–4):** `public.public_reports_v` includes `search_vec` for full-text search; `reports` `anon`/`other` `SELECT` policy itself enforces `status IN ('active','matched','claim_pending','resolved') AND created_at >= now() - interval '60 days'`.
- **Insert Guards & DB Rate-Limit Triggers (5–6):** `INSERT WITH CHECK` enforces `reports.status = 'active'` and photo path prefix `auth.uid()::text || '/%'`; `claims.status = 'pending'`, `handover_note_snapshot IS NULL`, `reviewed_at IS NULL`; `flags.status = 'open'`, `resolved_by IS NULL`. `BEFORE INSERT` triggers cap hourly inserts per user (`reports`: 10, `claims`: 10, `flags`: 15) alongside app-level limits.
- **Claim Acceptance Semantics (7):** Accepting a claim sets `claims.status = 'accepted'`, snapshots `handover_note`, keeps `reports.status = 'claim_pending'`, and auto-rejects other `pending` claims (with notifications); only `resolveReportAction` sets `resolved`. Partial unique index `uq_claims_one_accepted` (`claims(report_id) WHERE status = 'accepted'`) blocks multiple accepted claims; `claim_pending -> active` requires zero `pending` AND zero `accepted` claims.
- **Privacy RPCs & Service-Role Scope (8):** Finder/claimant profile reads use `SECURITY DEFINER` RPCs (`get_claims_for_owned_report`, `get_accepted_claim_handover`), never `service_role`. Service-role is restricted to `src/lib/matching/engine.ts`, `src/lib/notifications/service.ts`, and admin helpers that cannot use definer RPCs.
- **Sensitive Text Guard & Auth Rate-Limit Note (9–10):** `id_card`/`wallet_cards` forms warn against typing ID/card numbers, and server validation rejects descriptions with `>= 6` consecutive digits (Step 5). `SECURITY.md` notes app rate limits do not cover direct Supabase Auth calls while DB triggers backstop table mutations (Step 11).
- **Upload Size Cap (Vercel Limit):** Maximum uploaded photo size is capped at 4 MB (with a 5 MB Server Actions body size limit) to stay within Vercel's ~4.5 MB request body limit.
- **Gemini Quotas & Time Budgets:** Uses `GEMINI_MODEL` (`gemini-3.5-flash-lite`, default minimal thinking) plus optional `GEMINI_FALLBACK_MODEL` on 429/503; `guard.ts` enforces 15/hr per user and 14/min + 450/day per model (under the 15 RPM / 500 RPD free tier); timeouts are 8s (`describe`), 6s (`improve`), 5s (`compare`), and matching caps total runtime at 7s (skipping Gemini when under 3s remain).
