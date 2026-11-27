# SOC Forge delivery progress

Work is tracked against the requested phases. A phase is checked only after its deliverables and relevant verification are complete. The initial workspace was empty; the enclosing home-directory Git repository has unrelated changes, so work is isolated in this directory.

- [x] **1. Plan** — architecture, data model, decisions and content guide written.
- [x] **2. Scaffold** — Next.js/TypeScript/Tailwind/shadcn setup, environment template, ESLint/Vitest/Playwright, initial Supabase schema and RLS/storage policies, and idempotent path seed script.
- [x] **3. Auth and learner shell** — Supabase email/Google auth UI, confirmation/OAuth callback, role-protected routes, sign-out, public profile bootstrap and dashboard shell.
- [x] **4. LMS core** — published path/module/lesson navigation, Markdown lesson viewer, completion tracking and path progress display.
- [x] **5. Lab engine** — SQLite-WASM read-only query console, command-limited xterm simulation, private synthetic dataset access, server-only answer verification, salted/encrypted answer material, keyed attempt digests, transactional solve awards, rate limiting, hints and solve-gated solutions.
- [x] **6. Gamification** — six point ranks, three seeded badges (including `first-solve`), award triggers, UTC streaks, personal summary, global/per-path leaderboard, completion-gated unique certificates, public verification and PDF/QR delivery. PGlite runs the migrations and verifies seed catalogs, first solve award, rank, streak, certificate idempotence and learner privacy. Retained pgTAP coverage is available for Supabase CI.
- [x] **6b. Facilitator portal** — facilitator role and route guard; author-owned course/module/lesson/lab/question/hint/solution creation and editing; private answer/hint storage; review submission and admin approval; cohorts, invites, assignments, announcements, cohort progress/attempt/time/score reports and CSV; ownership/cohort RLS; opt-in demo facilitator provisioning. PGlite verifies learner/facilitator/admin role separation, cross-facilitator denial and cohort-only progress; route unit tests cover portal boundaries. Remaining email notifications are part of Phase 8.
- [x] **7. Admin panel** — admin governance/review, facilitator promotion/deactivation, learner activation/deactivation, content inventory/audit display, admin-only aggregate analytics, and path/module/lesson/lab/question/hint/solution CRUD. The shared Markdown editor powers authoring; private answers/hints use server RPCs. JSON export paginates and excludes private material; import validates relationships, imports as drafts and rolls back on errors. PGlite verifies database permissions and audited account controls; a live Supabase API import/export smoke test remains unrun because no project credentials or local Supabase stack are configured.
- [x] **8. Automation** — durable outbox, signup/content moderation events, idempotent deadline reminders and weekly cohort digest jobs; signed, timestamped HMAC claim/ack/enqueue endpoints with one-use nonce replay protection and a 60-request/minute limit; loopback-only n8n+PostgreSQL Compose; and three importable workflows. PGlite verifies authorization, delivery/retry behavior, reminders, digests, nonce replay and the rate limit; signature/body tests verify payload signing, expiry, bounded request size and UTF-8 validation. Full typecheck, lint, 29 tests and production build pass; Compose/workflow files parse. Live Docker/SMTP execution remains unverified because Docker is not installed.
- [ ] **9. Content** — complete Foundations and Intermediate content and labs.
- [ ] **10. Hardening and QA** — security, tests, accessibility and performance checks.
- [ ] **11. Deployment guide** — setup, deployment, cost breakdown and quickstart.

Phase 1 committed as `f5afba4` (`docs: plan SOC Forge platform`).

Phase 2 committed as `b3f5159` (`feat: scaffold SOC Forge application and database`).

Phases 3 and 4 committed as `e551151` and `c0bc851`. Phase 5 implementation committed after isolated production build, ESLint, TypeScript, unit tests (11 passing), and an HTTP home-page smoke test (200). The app's production route manifest includes the learner path, lesson and lab pages.

Re-oriented after an interrupted session. `npm ci`, typecheck, lint, unit tests (11 passing), and production build all pass after the gamification application changes. npm reports 5 dependency audit advisories (2 moderate, 1 high, 2 critical); Node v22.5.1 is below one package's recommended v22.13+ engine. Docker and the Supabase CLI are not installed, and no cloud credentials are configured. `npm run db:start`, `npm run db:reset`, and `npm run db:test` provide a local Supabase verification path; database tests have not run here because Docker is unavailable.

Playwright is configured, but its browser smoke test could not run because Chromium was not installed; a prior browser download was incomplete. `npm ci` regenerated the ignored SQL WASM asset.

Phase 6 implementation committed as `0712ed5` (`feat: add learner gamification and certificates`). TypeScript, ESLint, 11 unit tests and production build pass; pgTAP database assertions remain unexecuted pending Docker availability.

Facilitator/admin implementation committed as `15761f9`; PGlite verification and migration fixes committed as `3fac8be`; analytics committed as `4f2ecf3`; Phase 7 content management as `621ad2c`; learner account controls as `77bc3f8`; Phase 7 status as `0f16a26`; solution review fix as `89e4a87`; and the durable outbox as `6e67361`. Phase 8 implementation and local verification are complete. **Next:** commit the signed endpoints, HMAC verification, replay/rate-limit enforcement, n8n workflows and Compose; then begin Phase 9 by auditing the existing seeded content and completing the two paths. Phases 9-11 remain pending.
