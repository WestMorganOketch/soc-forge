# Security and QA checklist

## Verified locally

- [x] Every application base table in `public` and `private` has row-level security enabled. The PGlite catalog audit checks `pg_class.relrowsecurity`; it found two private workflow tables without RLS, now enabled by `202612010001_private_table_rls_hardening.sql`.
- [x] The server-only Supabase secret-key role receives explicit schema/table/sequence/function grants in `202612020001_service_role_grants.sql`; PGlite verifies the grants do not disable RLS. The linked project returned `permission denied for table learning_paths` before this migration is applied.
- [x] PGlite tests cover learner/facilitator/admin separation, cross-facilitator content denial, cohort-scoped learner reporting, account suspension, and answer/hint privacy.
- [x] Missing Supabase Auth sessions now redirect through the protected-route flow; other authentication errors remain visible instead of becoming redirects.
- [x] Protected-route middleware is located at `src/middleware.ts` alongside the `src/app` router. The clean-build middleware manifest includes its matchers, and Playwright verifies HTTP 307 redirects for signed-out dashboard, staff, and path routes.
- [x] Canonical answer rules and hint text are stored through private server-side RPCs. Lab attempts retain keyed digests, not submitted plaintext. Dataset fixtures contain synthetic records only.
- [x] Automation APIs require timestamped HMAC signatures, one-use UUID nonces, a five-minute window, bounded request bodies, and a database-backed limit of 60 requests per minute. n8n receives no Supabase service-role key.
- [x] Learner-facing routes, the bounded SPL parser/compiler, admin import/export sanitization, and role-route decisions have focused tests. DuckDB-WASM runs against the signed synthetic dataset in the browser; its worker and WASM assets are served locally.
- [x] A local Chromium smoke harness loaded the DuckDB-WASM worker, queried synthetic JSON with `stats count by status`, and rendered bounded results. The pipeline only compiles a restricted query grammar and does not accept arbitrary SQL.
- [x] `npm audit` and `npm audit --omit=dev` report zero vulnerabilities after pinning patched PostCSS beneath Next.js and updating Vitest to its patched release.
- [x] TypeScript, ESLint, Vitest, and production build are run for the current phase.
- [x] Lesson completion is enforced by database RPCs: server-observed elapsed time, every Markdown section acknowledged, and a 70% server-graded checkpoint are required. Direct learner writes to `lesson_progress` are revoked; checkpoint answers and submitted responses are salted digests/private material.
- [x] PGlite exercises hierarchy constraints, repeat application of the lesson-gates migration, direct-write denial, reading-time/section/quiz gates, hashed answer storage, and cohort-scoped week overrides.
- [x] Artifact submissions require an active learner and a matching active cohort assignment to a published submission-enabled lab. PGlite verifies learner-only submission, facilitator-only cohort review, admin visibility, private-file RLS, immutable submitted content, grading bounds, and an audit event. Uploads are limited to UTF-8 text/Markdown, PDF, PNG, or JPEG and 10 MB; downloads use short-lived signed URLs after an RLS-protected lookup.
- [x] Supplemental email-header, printable-string, UTF-8 text hashing, and CVSS calculator tools run locally with bounded inputs. The static viewer does not execute binaries or upload samples; indicator enrichment remains offline.

## Manual or environment-dependent checks

- [ ] Apply migrations and run retained pgTAP tests against local Supabase/PostgreSQL. Docker and the Supabase CLI are not available in this environment.
- [ ] Exercise a real Supabase Storage upload/download and learner-to-facilitator grading flow after applying `202612040001_artifact_submissions.sql`; PGlite verifies PostgreSQL policies but does not implement the Storage API.
- [ ] The linked hosted database currently lacks `labs.submission_required` from `202612040001_artifact_submissions.sql`, so lab-page E2E and real artifact-flow checks require applying that migration and reseeding first. No hosted database changes were made in this task.
- [x] All 6 Playwright checks pass against the configured E2E accounts after applying `202612030001_lesson_completion_gates.sql` and reseeding. The learner path assertion verifies the week/root/sub-module/first-lesson hierarchy with exact accessible names. Keep dedicated E2E credentials in `.env.local` or CI secrets; quote local password values containing dotenv comment/expansion syntax, and never use production accounts.
- [ ] Complete keyboard-only and screen-reader checks, including focus order, zoom/reflow, contrast, and error announcements. Existing pages use semantic headings, labels, landmarks, and status text, but this is not a substitute for assistive-technology testing.
- [ ] Measure deployed Core Web Vitals and load behavior with representative content and data. The local Next.js production build currently reports a largest route First Load JS of about 197 kB; no hosted Lighthouse or load test has been run.
- [ ] Re-run `npm audit` immediately before deployment; this result applies to the current lockfile and can change as new advisories are published. Node v22.5.1 emits an engine warning for `eslint-visitor-keys`, which requires Node 22.13+ (or Node 20.19+).

## Safe local verification

```powershell
npm test -- --run
npm run typecheck
npm run lint
npm run build
npm run db:start
npm run db:reset
npm run db:test
npm run test:e2e
```

The database and authenticated browser checks require local Supabase plus seeded test users. PGlite is the no-Docker migration/RLS regression path, not a replacement for testing the hosted Supabase API or its Auth and Storage services.
