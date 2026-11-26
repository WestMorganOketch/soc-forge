# SOC Forge delivery progress

Work is tracked against the requested phases. A phase is checked only after its deliverables and relevant verification are complete. The initial workspace was empty; the enclosing home-directory Git repository has unrelated changes, so work is isolated in this directory.

- [x] **1. Plan** — architecture, data model, decisions and content guide written.
- [x] **2. Scaffold** — Next.js/TypeScript/Tailwind/shadcn setup, environment template, ESLint/Vitest/Playwright, initial Supabase schema and RLS/storage policies, and idempotent path seed script.
- [x] **3. Auth and learner shell** — Supabase email/Google auth UI, confirmation/OAuth callback, role-protected routes, sign-out, public profile bootstrap and dashboard shell.
- [x] **4. LMS core** — published path/module/lesson navigation, Markdown lesson viewer, completion tracking and path progress display.
- [ ] **5. Lab engine** — browser tools, safe answer verification, points/hints and rate limiting.
- [ ] **6. Gamification** — ranks, badges, streaks, leaderboard and certificates.
- [ ] **7. Admin panel** — authoring, management, analytics, audit and import/export.
- [ ] **8. Automation** — signed webhook endpoints, Compose and importable n8n workflows.
- [ ] **9. Content** — complete Foundations and Intermediate content and labs.
- [ ] **10. Hardening and QA** — security, tests, accessibility and performance checks.
- [ ] **11. Deployment guide** — setup, deployment, cost breakdown and quickstart.

Phase 1 committed as `f5afba4` (`docs: plan SOC Forge platform`).

Phase 2 committed as `b3f5159` (`feat: scaffold SOC Forge application and database`).

Phases 3 and 4 verification: `npm run build`, `npm run lint`, `npm run typecheck`, and `npm test` pass. Playwright is configured, but the smoke test could not run because its Chromium download was incomplete in this environment. The Supabase migration has not been applied: Docker/Supabase CLI and project credentials are unavailable here. Configure a Supabase project and apply migrations before using data-backed routes or `npm run seed`.
