# Security Policy & Architecture Summary

CampusFind is designed with defense-in-depth across Next.js server boundaries, Postgres Row Level Security (RLS), `SECURITY DEFINER` RPCs, and Supabase Storage policies.

## Implemented Controls

- **Authentication & Role Enforcement (`src/lib/auth/session.ts`, `src/app/auth/callback/route.ts`):**
  - Supports **Continue with Google** (Supabase Auth PKCE OAuth flow) and email + password via `@supabase/ssr`.
  - Uses cookie-based SSR sessions and `supabase.auth.getUser()` (never `getSession()`) for server-side authorization.
  - `requireActiveUser()` and `requireAdmin()` query `public.profiles` (`role`, `account_status`) from Postgres on every call rather than trusting JWT metadata or client inputs.
  - Role promotion is restricted to manual SQL administration; `handle_new_user()` (`0008_oauth_display_name.sql`) normalizes OAuth display names (`display_name` / `full_name` / `name`) while hardcoding `role = 'user'` and `account_status = 'active'` regardless of metadata. Triggers block client/API updates to `profiles.role` and self-updates to `profiles.account_status`.
  - **OAuth Redirect & Linking Safety:** `googleSignInAction` builds `redirectTo` exclusively from `NEXT_PUBLIC_SITE_URL` (never request headers), `/auth/callback` validates `next` with `getSafeRedirectPath()` and returns `Cache-Control: no-store`, and manual identity linking is never performed. **Supabase Auth must have "Confirm email" enabled before turning on the Google provider** so unverified email signups cannot auto-link to a Google account with the same address.
- **Database RLS & Transition Integrity (`supabase/migrations/0001`–`0008`):**
  - RLS is enabled (deny-by-default) on all 9 tables (`profiles`, `reports`, `report_private_details`, `claims`, `matches`, `notifications`, `flags`, `rate_limits`, `audit_log`).
  - Public browse/search queries read only from `public_reports_v` (`security_invoker = true`), which excludes private details, private photo paths, expired/rejected reports, and reports older than 60 days.
  - Direct client/action updates to `reports.status` and `claims.status` are blocked by SQL triggers; state changes execute exclusively through `SECURITY DEFINER` RPCs (`SET search_path = ''`, fully qualified identifiers).
- **Private Data & Uploads (`src/lib/uploads/`, `src/lib/reports/`):**
  - Photos (`<= 4 MB`) are checked server-side for declared MIME (`image/jpeg`, `image/png`, `image/webp`) matching leading magic bytes; client filenames are discarded in favor of `<user_id>/<report_id>/<uuid>.<ext>`.
  - `id_card` and `wallet_cards` photos are stored in the private `report-photos-private` bucket and served only after server-side owner/admin verification via 60-second signed URLs.
  - Form and server validation reject runs of 6+ consecutive digits in `id_card` and `wallet_cards` titles/descriptions.
- **Rate Limiting & Origin Protection (`src/lib/rate-limit/`, `src/lib/security/origin.ts`):**
  - Mutations, auth actions, uploads, and Gemini routes enforce fail-closed Postgres rate limits (`consume_rate_limit`), backstopped by `BEFORE INSERT` triggers (`10` reports/hr, `10` claims/hr, `15` flags/hr).
  - State-changing API routes (`/api/gemini/*`) verify the `Origin` header against the request host / `NEXT_PUBLIC_SITE_URL` host (`403` with `Cache-Control: no-store`).
- **Gemini AI Isolation (`src/lib/gemini/`):**
  - `GEMINI_API_KEY` and `createSupabaseAdminClient()` are isolated in `import "server-only"` modules.
  - Sensitive-category photos (`id_card`, `wallet_cards`) are blocked from `/api/gemini/describe` before Gemini is invoked, and any sensitive hint detected by AI discards output.
  - User text is sanitized (`<` and `>` replaced) inside `<user_data>...</user_data>` tags; responses require JSON validated and clamped by strict Zod schemas.

## Known Limitations (Honest Scope Disclosures)

1. **Image EXIF / metadata is not stripped:** Uploaded JPEG, PNG, and WebP photos are validated by size, MIME, and magic bytes, but EXIF metadata stripping is not implemented.
2. **Content-Security-Policy (CSP) header is not yet configured:** [next.config.ts](next.config.ts) sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`, and `poweredByHeader: false`, but does not yet set a `Content-Security-Policy` header.
3. **Email confirmation before Google OAuth:** Email confirmation was initially disabled for challenge email/password onboarding, **but Supabase Auth MUST have "Confirm email" enabled before the Google OAuth provider is turned on** to prevent unverified email accounts from auto-linking with a verified Google login.
4. **Supabase Auth direct endpoints:** App-level `consume_rate_limit` protects Next.js Server Actions, while direct calls to hosted Supabase Auth endpoints are governed by Supabase's own built-in rate limits (and Postgres `BEFORE INSERT` triggers protect table mutations).
5. **Automated tests use mocks:** Vitest unit test suites mock Supabase and `@google/genai`. Live Supabase RLS isolation (`supabase/tests/rls_isolation.sql`), hosted uploads, signed URLs, and live Gemini calls require verification against hosted instances.
