# Decisions

## Product and implementation choices

- **Identity:** The platform's unique identity is **SevenWest**; the product is presented as SOC Forge by SevenWest.
- **Initial scope:** Build a usable, secure foundations-first vertical slice before breadth. Do not claim unmet phase acceptance criteria as complete.
- **Deployment:** Prefer Supabase + Vercel free tiers for the simplest documented deployment; keep n8n self-hosted via Docker Compose. Free quotas are subject to provider changes.
- **Lab runtime:** Browser-only tools operate on synthetic, bundled/static datasets. The shell is a simulation, not an operating-system shell.
- **Answer checking:** Canonical answers and salts stay server-only. Use a server-side pepper or per-user HMAC derivation for dynamic flags; salted hashes alone do not safely support numeric-range and regex verification, so such types require narrowly scoped server-only verification metadata and must never be returned to clients.
- **Content portability:** Course content and synthetic datasets should be versionable in the repository and seedable idempotently.
- **Unspecified design choices:** Choose accessible, responsive UI defaults and minimal dependencies. Avoid paid services and avoid hosting vulnerable machines.
- **Repository safety:** The provided `sec-lab` directory was empty and is nested in an existing home-directory Git repository containing unrelated changes. Work is isolated in a nested Git repository in `sec-lab`; do not stage or commit any parent-repository files.
- **Gamification ranks:** Rank is derived from the learner's available points (earned solve points minus hint costs), so it cannot drift from the ledger: Script Kiddie (0), Analyst Trainee (100), Tier 1 (500), Tier 2 (1,500), Tier 3 (3,500), and SOC Lead (7,000).
- **Gamification events:** A UTC day with a completed lesson or lab attempt counts as activity. Current streak includes today, or yesterday when activity has not yet occurred today. Badges are seeded by stable slug and awarded once.
- **Path completion:** A path is complete when all its published lessons are marked complete and all its published labs are solved. Empty paths do not issue certificates.
- **Certificate privacy:** Each user/path pair has one random, non-guessable verification token. Public verification discloses only the learner's public username, published path title, and issue date; the PDF is generated server-side.
- **Local database verification:** Use the Supabase CLI local stack (`supabase start`, `supabase db reset`, `supabase test db`) as the supported migration and database-test path. It requires Docker but no cloud project or credentials.
- **Embedded database verification:** Use PGlite in Vitest for offline migration and RLS checks when Docker/Supabase CLI are unavailable. Migration files are executed once in lexical order and tracked by a test-only ledger (matching standard migration runner semantics); repeat invocation skips applied DDL. Supabase Auth/Storage are narrowly shimmed for tests, while PostgreSQL migrations, functions and RLS execute in PGlite. Keep pgTAP for full Supabase CI.
- **Facilitator authorization:** Facilitators own their authored content; review/publish transitions are admin-controlled when review is required. Cohort queries always constrain both facilitator ownership and membership. Learner role remains the default and cannot self-promote.
- **Facilitator content editing:** Content edits after submission reset the item to draft. Questions and hints use server-only RPCs and private storage; edit forms never fetch canonical answers or hint text, requiring new private values when replacing them.
- **Cohort access:** Enrollment is invite-code based and idempotent. Cohort membership, not facilitator role alone, grants learner reporting access; CSV exports use the same cohort-scoped data.
- **Facilitator seed account:** Demo facilitator creation is opt-in and requires operator-supplied email/password environment variables; no default credential is seeded.
- **Content portability:** Admin JSON exports never include answer rules or private hint text. Import requires operators to supply those private values at upload time, stores them only through private server-side hash/encryption functions, imports content unpublished, and requires datasets to be uploaded separately.
- **Publication authorization:** Facilitator auto-publication uses a transaction-scoped, private-database authorization row rather than a client-settable custom GUC; content triggers require that row, admin authorization, or service role for publishing.
- **Account deactivation:** Admin deactivation timestamps `profiles.suspended_at` and preserves the account's role and Supabase Auth identity for auditability and later reactivation. Administrator accounts are excluded from this control.
- **Automation delivery:** Notifications are committed to a database outbox alongside their source events. n8n claims with leases, retries failures up to five times and acknowledges delivery; scheduled reminders and digests use unique dedupe keys. n8n never receives answer material.
- **Next.js PostCSS security override:** Next.js 15.5.29 pins vulnerable PostCSS 8.4.31, while its declared APIs remain compatible with patched PostCSS 8.5.34. Override only Next.js's nested PostCSS dependency rather than forcing a breaking Next.js 16 upgrade; recheck `npm audit` and production build after updates.

## Deferred production prerequisites

OAuth credentials, Supabase project URL/keys, email SMTP or Resend credentials, a webhook signing secret, and deployment domains must be supplied by the operator. Local development may use Supabase CLI/Docker; no secrets are checked in.

## 2026-11-29 product redesign decisions

- **Visual identity:** Keep SevenWest/SOC Forge, but give each authenticated role a dedicated portal shell and accent: learner = acid green, facilitator = cyan, admin = amber. Use CSS-generated grid/scanline effects, inline SVG, system sans body text, and monospace operational labels. Do not fetch remote fonts, imagery, or paid assets.
- **Portal data:** Visualizations must represent real database values. When an underlying metric is unavailable or empty, show a clear empty state instead of fabricated progress, scores, activity, or cohort health.
- **Next.js middleware placement:** The App Router lives under `src/app`, so protected-route middleware lives at `src/middleware.ts`. The clean-build middleware manifest must include its matchers; server-component redirects alone can arrive as streamed HTTP 200 responses.
- **Learning hierarchy:** Keep `modules` as the week/module unit and add a nullable self-reference for nested sub-modules plus an optional week index. Lessons and labs attach to either level; existing module-based assignments remain valid.
- **Completion gates:** A server-owned progress row is the source of truth. Time accrues through bounded server calls; section acknowledgements are recorded through authenticated server mutations; checkpoint answer material is hashed and private. Completion is an RPC decision requiring all configured gates, never a client-set completion timestamp.
- **Checkpoint privacy:** Store checkpoint prompts/options separately from private keyed correct-answer digests; retain only a keyed digest and correctness flag for submitted responses. Do not ship answer rules or raw answers to the browser or store plaintext submissions.
- **Checkpoint coverage:** New and pre-existing lessons receive a default defensive-reasoning checkpoint if no authored checkpoint exists, so a lesson cannot be completed without a quiz. Repository seed data replaces defaults with lesson-specific questions and privately hashed correct-option IDs. Visibility acknowledgements and server-observed elapsed timestamps are progress gates, not proof of human attention.
- **Week unlocks:** `week_number` is unique per path root; child modules inherit the parent's path and cannot nest further. A week unlocks only after all published lessons and labs in the immediately previous week are complete/solved. A facilitator can override this for members of their own cohort with a recorded reason; lesson, lab-attempt, and hint paths share the database unlock check.
- **Browser tools:** All terminal commands, SIEM searches, enrichment results and forensic artifacts operate on synthetic local datasets. No real network requests to targets, arbitrary shell execution, exploit payloads, malware, or paid analysis APIs.
- **Artifact submissions:** Accept bounded text/image/document files into a private storage bucket. Only the submitting learner, assigned cohort facilitator, and admins can read them; feedback and scores are separate audited records.
- **Curriculum:** Author original explanations and synthetic investigations. External HTB Academy/TryHackMe references are optional pointers to resource names/pages, never copied lesson text or screenshots.
