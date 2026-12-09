# CampusFind: non-negotiable rules for any coding agent

## Git and repository
- Only ONE branch exists: `main`. Never create branches, worktrees, tags or forks. Commit directly to `main`, small commits, clear messages.
- Never commit: .env* (except .env.example with placeholders), node_modules, .next, build output, images/binaries/videos, database dumps, anything containing personal data or secrets. Repo must stay under 10 MB.
- Before every commit run `git status` and confirm nothing sensitive or large is staged.

## Scope discipline
- Do ONLY what the current prompt asks. Do not refactor, restyle or "improve" completed code unless the prompt says so.
- Do not add features, pages or dependencies that were not requested. Before adding any dependency, state its name and why; prefer the standard library and already-installed packages.
- Out of scope for the whole project: native/mobile apps, chat, maps, payments, reputation systems, chatbots, microservices.

## Stack (fixed)
Next.js (App Router) + TypeScript (strict) + Tailwind CSS; Supabase (Postgres, Auth, Storage); Gemini via the official @google/genai SDK; Zod for all validation; Vitest for tests; deployed on Vercel.

## Code quality
- No `any`, no `@ts-ignore`, no dead code, no commented-out code, no console.log in committed code.
- Small single-purpose modules. Business logic lives in `src/lib/<module>/` (auth, reports, claims, matching, gemini, notifications, admin, uploads, rate-limit), never inside React components.
- Every server action / route handler: authenticate -> authorize -> validate with Zod (explicit field allowlist) -> act -> return a typed result. Never spread request bodies into DB calls.
- Every page and list has loading, empty and error states. Forms show field-level errors and a submitting state.
- Accessibility: semantic HTML, labelled inputs, alt text, visible focus, keyboard operable, WCAG AA contrast, responsive from 360px up.
- Use human-readable error messages for users; never leak stack traces, SQL errors or secrets.

## Security (applies to every prompt)
- Authorization is enforced server-side AND by Supabase RLS (deny by default). Never trust client-supplied user IDs, roles, statuses or owner fields; derive identity from the session.
- Roles are changed only by a trusted SQL/admin process, never by any user-reachable endpoint. Users must not be able to update `role`, `status`, `user_id` or similar protected columns.
- Private claim evidence and private found-item details live in separate tables/buckets and are readable only by the owner, the relevant finder/claimant, and admins. Public queries must select explicit public columns only.
- The service-role key and GEMINI_API_KEY are used only in server-only modules (`import 'server-only'`), never prefixed NEXT_PUBLIC_, never logged, never sent to the client.
- Render user content only as escaped text (no dangerouslySetInnerHTML). Set security headers and a restrictive CSP in next.config.
- Uploads: validate size, extension, MIME AND magic bytes server-side; allow only JPEG/PNG/WebP; random server-generated filenames; never trust the client filename.
- State-changing route handlers must verify the Origin header; use Server Actions where possible.
- All database access uses the Supabase client or parameterized RPC; never string-concatenate SQL or filter expressions from user input (including search terms).
- Gemini output is untrusted data: request JSON, validate with Zod, clamp lengths, strip anything not in the schema. User text is passed as quoted data, never as instructions. Gemini may never approve claims, change roles, change ownership or alter status. The app must fully work if Gemini fails.
- Rate-limit all mutations and all Gemini-backed endpoints.

## Honesty
- Never say a test passed, a check is secure, or a feature works unless you actually ran it and can show the output. Otherwise say "unverified".
- Do not invent library APIs. Check installed package types/docs. If unsure, say so.

## Definition of done for every prompt
Run and report real output of: `npx tsc --noEmit`, `npm run lint`, `npm test` (once tests exist), `npm run build`. Then give: files created/changed, dependencies added, assumptions made, anything unverified, and the commit hash. Stop and wait for the next prompt.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
