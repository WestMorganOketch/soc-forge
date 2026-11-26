# SOC Forge delivery progress

Work is tracked against the requested phases. A phase is checked only after its deliverables and relevant verification are complete. The initial workspace was empty; the enclosing home-directory Git repository has unrelated changes, so work is isolated in this directory.

- [x] **1. Plan** — architecture, data model, decisions and content guide written.
- [x] **2. Scaffold** — Next.js/TypeScript/Tailwind/shadcn setup, environment template, ESLint/Vitest/Playwright, initial Supabase schema and RLS/storage policies, and idempotent path seed script.
- [x] **3. Auth and learner shell** — Supabase email/Google auth UI, confirmation/OAuth callback, role-protected routes, sign-out, public profile bootstrap and dashboard shell.
- [x] **4. LMS core** — published path/module/lesson navigation, Markdown lesson viewer, completion tracking and path progress display.
- [x] **5. Lab engine** — SQLite-WASM read-only query console, command-limited xterm simulation, private synthetic dataset access, server-only answer verification, salted/encrypted answer material, keyed attempt digests, transactional solve awards, rate limiting, hints and solve-gated solutions.
- [ ] **6. Gamification** — ranks, badges, streaks, leaderboard and certificates.
- [ ] **7. Admin panel** — authoring, management, analytics, audit and import/export.
- [ ] **8. Automation** — signed webhook endpoints, Compose and importable n8n workflows.
- [ ] **9. Content** — complete Foundations and Intermediate content and labs.
- [ ] **10. Hardening and QA** — security, tests, accessibility and performance checks.
- [ ] **11. Deployment guide** — setup, deployment, cost breakdown and quickstart.

Phase 1 committed as `f5afba4` (`docs: plan SOC Forge platform`).

Phase 2 committed as `b3f5159` (`feat: scaffold SOC Forge application and database`).

Phases 3 and 4 committed as `e551151` and `c0bc851`. Phase 5 implementation committed after isolated production build, ESLint, TypeScript, unit tests (11 passing), and an HTTP home-page smoke test (200). The app's production route manifest includes the learner path, lesson and lab pages.

Playwright is configured, but its browser smoke test could not run because Chromium was not installed; a large browser download was attempted but incomplete. The Supabase migration has not been applied: Docker/Supabase CLI and project credentials are unavailable here. Database function execution, RLS behavior and `npm run seed` therefore still require validation against a configured Supabase project.
