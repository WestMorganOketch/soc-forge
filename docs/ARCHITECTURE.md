# SOC Forge architecture

SOC Forge is a browser-first security operations learning platform. Its identity and product name are **SevenWest** (SOC Forge by SevenWest).

## System shape

- **Web:** Next.js App Router, TypeScript, Tailwind CSS. Server Components render course content; Server Actions or route handlers own mutations.
- **Identity and data:** Supabase Auth and Postgres. Content, progress, attempts, moderation and audit data are protected by row-level security. Supabase Storage holds published synthetic datasets and generated certificates.
- **Portals:** Admin, facilitator and learner are distinct roles. Middleware protects `/admin` and `/facilitator`; server actions verify roles independently, and Postgres RLS/ownership triggers enforce content and cohort boundaries.
- **Content portability:** The admin console manages the complete content tree, stores answer rules and hint text only through private server-side functions, and exports content without those private values. Imports validate relationships, create draft content, separately hash/encrypt private materials and require dataset re-upload.
- **Labs:** Static, synthetic datasets are downloaded to the browser. A sandboxed simulated shell and browser-only parsers provide the exercise tools; no learner-specific VM is hosted. Heavy labs are optional local Docker Compose projects.
- **Verification:** Answers are normalized and salted/peppered hashes are compared server-side. User-specific flags are derived using a server secret. Secrets and canonical answers never enter browser bundles or API responses.
- **Automation:** Database triggers and scheduled RPCs write notifications to a transactional outbox. A self-hosted n8n Docker Compose service claims work through signed, rate-limited application endpoints; workflow credentials are configured locally and are not committed.
- **Delivery:** Vercel or Cloudflare Pages for the application; Supabase free tier for managed data/auth/storage; GitHub Actions for checks. A local development setup can use Supabase CLI and Docker.

## Trust boundaries

1. The browser is untrusted. It receives published lesson text and datasets only, never answer keys, HMAC secrets, privileged role claims, or admin-only records.
2. Authenticated mutations validate their input with Zod, authenticate the session and enforce authorization independently of the UI.
3. RLS is the database backstop for every application table. Service-role credentials are server-only.
4. The n8n ingress validates timestamp, shared-secret HMAC and event schema before accepting events. It has no direct public database credentials unless explicitly configured.
5. Lab content is synthetic and static. No scanner, exploit runner, arbitrary command execution, or third-party target access is provided.

## Request flows

- Signup -> Supabase Auth -> profile and outbox triggers -> signed n8n welcome notification.
- Lesson completion -> authenticated server mutation -> RLS-protected progress row -> dashboard aggregation.
- Lab answer -> authenticated server action -> per-user rate limit -> server-only answer check -> append attempt -> award points once -> signed solve event.
- Facilitator submissions -> review-required queue or configured auto-publish -> administrator decision and audit event.
- Audit moderation events, scheduled assignment reminders and weekly cohort aggregates -> transactional outbox -> retryable n8n email dispatcher.
- Cohort join -> invite-code RPC -> member-scoped announcements and assignments; cohort reports are constrained to the facilitator's own cohort roster.

## Quality and operations

TypeScript strict mode, ESLint, Vitest unit tests, Playwright smoke tests and database migration checks form the baseline. Environment variables are validated at startup and `.env.example` contains placeholders only. Backups and exports are documented as operator-run tasks; free-tier availability and quotas can change and must be checked before production use.
