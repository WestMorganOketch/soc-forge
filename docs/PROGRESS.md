# SOC Forge delivery progress

Work is tracked against the requested phases. A phase is checked only after its deliverables and relevant verification are complete. The initial workspace was empty; the enclosing home-directory Git repository has unrelated changes, so work is isolated in this directory.

- [x] **1. Plan** — architecture, data model, decisions and content guide written.
- [x] **2. Scaffold** — Next.js/TypeScript/Tailwind/shadcn setup, environment template, ESLint/Vitest/Playwright, initial Supabase schema and RLS/storage policies, and idempotent path seed script.
- [x] **3. Auth and learner shell** — Supabase email/Google auth UI, confirmation/OAuth callback, role-protected routes, sign-out, public profile bootstrap and dashboard shell.
- [x] **4. LMS core** — published path/module/lesson navigation, Markdown lesson viewer, completion tracking and path progress display.
- [x] **5. Lab engine** — SQLite-WASM read-only query console, command-limited xterm simulation, private synthetic dataset access, server-only answer verification, salted/encrypted answer material, keyed attempt digests, transactional solve awards, rate limiting, hints and solve-gated solutions.
- [ ] **6. Gamification** — implementation in place; database validation remains. The migration defines six point ranks, three idempotently seeded badges and award triggers, UTC streak recording, personal summary and global/per-path leaderboard RPCs, and completion-gated idempotent certificate issuance/public verification. The learner dashboard/profile, leaderboard, public verification page and on-demand PDF/QR route are implemented. Nine pgTAP assertions cover awards, rank, streak, certificate and leaderboard behavior; they require execution on the local Supabase stack.
- [ ] **6b. Facilitator portal** — implementation is in progress. Added the facilitator role and route guard, author-owned course/module/lesson/lab/question/hint/solution creation and editing, private answer/hint storage, review submission, cohorts/invites/assignments/announcements, cohort progress and CSV export, lesson time tracking, and ownership/cohort RLS. Added opt-in demo facilitator provisioning. Admin review settings, approve/reject, account promotion/deactivation, request handling, content inventory and audit display are implemented. Unit tests cover portal route roles; 15 pgTAP assertions cover ownership and cohort access but are not yet run because Docker/Supabase CLI are unavailable. **Not complete until database tests pass and workflows/integration are verified.**
- [ ] **7. Admin panel** — partial governance UI exists as part of 6b. General content CRUD/lab builder, user management beyond facilitator promotion, analytics and import/export remain.
- [ ] **8. Automation** — signed webhook endpoints, Compose and importable n8n workflows.
- [ ] **9. Content** — complete Foundations and Intermediate content and labs.
- [ ] **10. Hardening and QA** — security, tests, accessibility and performance checks.
- [ ] **11. Deployment guide** — setup, deployment, cost breakdown and quickstart.

Phase 1 committed as `f5afba4` (`docs: plan SOC Forge platform`).

Phase 2 committed as `b3f5159` (`feat: scaffold SOC Forge application and database`).

Phases 3 and 4 committed as `e551151` and `c0bc851`. Phase 5 implementation committed after isolated production build, ESLint, TypeScript, unit tests (11 passing), and an HTTP home-page smoke test (200). The app's production route manifest includes the learner path, lesson and lab pages.

Re-oriented after an interrupted session. `npm ci`, typecheck, lint, unit tests (11 passing), and production build all pass after the gamification application changes. npm reports 5 dependency audit advisories (2 moderate, 1 high, 2 critical); Node v22.5.1 is below one package's recommended v22.13+ engine. Docker and the Supabase CLI are not installed, and no cloud credentials are configured. `npm run db:start`, `npm run db:reset`, and `npm run db:test` provide a local Supabase verification path; database tests have not run here because Docker is unavailable.

Playwright is configured, but its browser smoke test could not run because Chromium was not installed; a prior browser download was incomplete. `npm ci` regenerated the ignored SQL WASM asset.

Phase 6 implementation committed as `0712ed5` (`feat: add learner gamification and certificates`). TypeScript, ESLint, 11 unit tests and production build pass; pgTAP database assertions remain unexecuted pending Docker availability.

Facilitator/admin work remains uncommitted and incomplete. The app checks passed after the authoring forms and seed typing fix: TypeScript, ESLint, 15 unit tests and production build. Added ownership and cohort pgTAP cases, but have not executed SQL tests. A local database stack is still blocked by missing Docker/Supabase CLI; no cloud credentials are configured. Next: verify all SQL migration/test behavior on local Postgres, then continue Phase 7 general admin CRUD and later phases. Do not mark 6b/7 complete or deploy before these checks.
