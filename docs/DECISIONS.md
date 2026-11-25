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

## Deferred production prerequisites

OAuth credentials, Supabase project URL/keys, email SMTP or Resend credentials, a webhook signing secret, and deployment domains must be supplied by the operator. Local development may use Supabase CLI/Docker; no secrets are checked in.
