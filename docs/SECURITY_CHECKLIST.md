# Security and QA checklist

## Verified locally

- [x] Every application base table in `public` and `private` has row-level security enabled. The PGlite catalog audit checks `pg_class.relrowsecurity`; it found two private workflow tables without RLS, now enabled by `202612010001_private_table_rls_hardening.sql`.
- [x] PGlite tests cover learner/facilitator/admin separation, cross-facilitator content denial, cohort-scoped learner reporting, account suspension, and answer/hint privacy.
- [x] Canonical answer rules and hint text are stored through private server-side RPCs. Lab attempts retain keyed digests, not submitted plaintext. Dataset fixtures contain synthetic records only.
- [x] Automation APIs require timestamped HMAC signatures, one-use UUID nonces, a five-minute window, bounded request bodies, and a database-backed limit of 60 requests per minute. n8n receives no Supabase service-role key.
- [x] Learner-facing routes, SQL query validation, admin import/export sanitization, and role-route decisions have focused tests.
- [x] `npm audit` and `npm audit --omit=dev` report zero vulnerabilities after pinning patched PostCSS beneath Next.js and updating Vitest to its patched release.
- [x] TypeScript, ESLint, Vitest, and production build are run for the current phase.

## Manual or environment-dependent checks

- [ ] Apply migrations and run retained pgTAP tests against local Supabase/PostgreSQL. Docker and the Supabase CLI are not available in this environment.
- [ ] Run authenticated learner, facilitator, and admin Playwright journeys against a seeded Supabase instance. The current Chromium run passed the public home and accessible-login checks; four protected-route/role tests were skipped because Supabase URL/anon key and test accounts are absent. Set `E2E_LEARNER_EMAIL`/`E2E_LEARNER_PASSWORD`, `E2E_FACILITATOR_EMAIL`/`E2E_FACILITATOR_PASSWORD`, and `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` to dedicated test accounts; never use production credentials.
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
