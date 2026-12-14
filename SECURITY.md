# Security Policy & Architecture Summary

CampusFind is designed with defense-in-depth across Next.js server boundaries, Postgres Row Level Security (RLS), `SECURITY DEFINER` RPCs, and Supabase Storage policies.

## Implemented Controls

- **Authentication & Role Enforcement (`src/lib/auth/session.ts`, `src/app/auth/callback/route.ts`):**
  - Uses **Google-only** sign-in via Supabase Auth PKCE OAuth (`@supabase/ssr`), with `/login` as the single sign-in route.
  - Uses cookie-based SSR sessions and `supabase.auth.getUser()` (never `getSession()`) for server-side authorization.
  - `requireActiveUser()` and `requireAdmin()` query `public.profiles` (`role`, `account_status`) from Postgres on every call rather than trusting JWT metadata or client inputs.
  - Role promotion is restricted to manual SQL administration; `handle_new_user()` (`0008_oauth_display_name.sql`) normalizes OAuth display names (`display_name` / `full_name` / `name`) while hardcoding `role = 'user'` and `account_status = 'active'` regardless of metadata. Triggers block client/API updates to `profiles.role` and self-updates to `profiles.account_status`.
  - **OAuth Redirect & Linking Safety:** `googleSignInAction` builds `redirectTo` exclusively from `NEXT_PUBLIC_SITE_URL` (never request headers), `/auth/callback` validates `next` with `getSafeRedirectPath()` and returns `Cache-Control: no-store`, and manual identity linking is never performed. To use this auth setup, the Supabase Email provider must be disabled (Authentication > Providers > Email).
- **Database RLS & Transition Integrity (`supabase/migrations/0001`–`0008`):**
  - RLS is enabled (deny-by-default) on all 9 tables (`profiles`, `reports`, `report_private_details`, `claims`, `matches`, `notifications`, `flags`, `rate_limits`, `audit_log`).
  - Public browse/search queries read only from `public_reports_v` (`security_invoker = true`), which excludes private details, private photo paths, expired/rejected reports, and reports older than 60 days.
  - Direct client/action updates to `reports.status` and `claims.status` are blocked by SQL triggers; state changes execute exclusively through `SECURITY DEFINER` RPCs (`SET search_path = ''`, fully qualified identifiers).
- **Private Data & Uploads (`src/lib/uploads/`, `src/lib/reports/`):**
  - Photos are scaled and compressed in the browser (`src/lib/uploads/compress-client.ts`) before upload; the server still validates every upload (`<= 4 MB`, declared MIME matching magic bytes) and re-encodes with `sharp` (`limitInputPixels: 40_000_000`, `.rotate()` without `.withMetadata()`) to strip embedded metadata before storage, discarding client filenames in favor of `<user_id>/<report_id>/<uuid>.<ext>`.
  - `id_card` and `wallet_cards` photos are stored in the private `report-photos-private` bucket and served only after server-side owner/admin verification via 60-second signed URLs.
  - Form and server validation reject runs of 6+ consecutive digits in `id_card` and `wallet_cards` titles/descriptions.
- **Rate Limiting & Origin Protection (`src/lib/rate-limit/`, `src/lib/security/origin.ts`):**
  - Mutations, auth actions, uploads, notification read actions (`120/5m` single, `20/5m` read-all), and Gemini routes enforce fail-closed Postgres rate limits (`consume_rate_limit`), backstopped by `BEFORE INSERT` triggers (`10` reports/hr, `10` claims/hr, `15` flags/hr).
  - State-changing API routes (`/api/gemini/*`) verify the `Origin` header against the request host / `NEXT_PUBLIC_SITE_URL` host (`403` with `Cache-Control: no-store`).
  - `/api/health` (`GET` only) is public, read-only, rate-insensitive, queries `public_reports_v` (`limit 1`) with the publishable key and `Cache-Control: no-store`, and leaks no error details or internal data.
- **Gemini AI Isolation (`src/lib/gemini/`):**
  - `GEMINI_API_KEY` and `createSupabaseAdminClient()` are isolated in `import "server-only"` modules.
  - Sensitive-category photos (`id_card`, `wallet_cards`) are blocked from `/api/gemini/describe` before Gemini is invoked, and any sensitive hint detected by AI discards output.
  - User text is sanitized (`<` and `>` replaced) inside `<user_data>...</user_data>` tags; responses require JSON validated and clamped by strict Zod schemas.

## Known Limitations (Honest Scope Disclosures)

1. **Content-Security-Policy (CSP) is currently Report-Only without nonces:** [next.config.ts](next.config.ts) sets `Content-Security-Policy-Report-Only` (via `buildReportOnlyCsp` in `src/lib/security/csp.ts`) alongside `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`, and `poweredByHeader: false`. `script-src` includes `'unsafe-inline'` (plus `'unsafe-eval'` in development) as a deliberate compromise because per-request nonces force dynamic rendering and break Next.js `cacheComponents` prerendering. Enforcing `Content-Security-Policy` is deferred until report-only verification in browser consoles.
2. **Supabase Auth direct endpoints:** App-level `consume_rate_limit` protects Next.js Server Actions, while direct calls to hosted Supabase Auth endpoints are governed by Supabase's own built-in rate limits (and Postgres `BEFORE INSERT` triggers protect table mutations).
3. **Automated tests use mocks:** Vitest unit test suites mock Supabase and `@google/genai`. Live Supabase RLS isolation (`supabase/tests/rls_isolation.sql`), hosted uploads, signed URLs, sharp execution on Vercel, and live Gemini calls require verification against hosted instances.
