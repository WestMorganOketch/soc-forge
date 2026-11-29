# SOC Forge data model

All tables use UUID primary keys and UTC timestamps. Enable RLS on every application table; use explicit policies for reads and mutations. Keep answer material in a server-only schema/table inaccessible to learner roles.

## Identity and authorization

- `profiles`: `id` references `auth.users`, unique public `username`, `display_name`, `avatar_path`, `role` (`learner`, `facilitator`, `admin`), suspension and timestamps. Direct learner reads expose only public profile fields; a definer RPC returns the signed-in user's own authorization state. Users may update safe profile fields only; role changes are administrative.
- `admin_audit_log`: actor, action, entity type/id, minimal metadata and timestamp. Only admins may read; inserts are server-controlled.

## Course content

- `learning_paths`: slug, title, description, published state, display order.
- `modules`: path, optional root week number, optional same-path root `parent_module_id` for a sub-module, slug, title, summary, display order and published state. Week number belongs only to roots; the schema rejects self-parenting and cross-path/nested parents.
- `lessons`: module, slug, title, markdown body, duration, display order, published state.
- `labs`: module, slug, title, scenario/briefing, objectives, dataset storage path, difficulty, estimated minutes, tags, ATT&CK identifiers, points and published state.
- `lab_solutions`: separate solution markdown, with stable UUID content ID and unique lab ID, visible only after that learner solves the lab or to authorized staff.
- `lab_questions`: lab, prompt, answer type, points and ordering. Salted hashes and encrypted regex/range rules live in the inaccessible `private.answer_keys` schema.
- `lab_hints`: published hint metadata and point cost; hint text is stored separately in `private.lab_hint_content` and revealed only by the atomic, point-checking unlock function.
- `lesson_checkpoint_questions`: lesson, ordered question/options; prompts and options are readable to signed-in learners, while answer salts and SHA-256 digests live only in `private.lesson_checkpoint_keys`.
- `lesson_checkpoint_submissions` and `lesson_checkpoint_responses`: server-scored attempts, pass state, per-answer correctness and salted answer digests; raw response text is never persisted.
- `lesson_section_progress`: per-user acknowledgements for the lesson's ordered Markdown sections. Browser visibility signals are treated as progress events, not cryptographic proof of attention.
- Facilitator-authored rows in `learning_paths`, `modules`, `lessons`, `labs`, `lab_questions`, `lab_hints` and `lab_solutions` carry `author_id` plus `review_status` (`draft`, `submitted`, `published`, `rejected`). Parent ownership is checked by database triggers; changing submitted content returns it to draft. Private answer and hint content stays in the server-only storage tables, not these editor queries.

## Facilitator cohorts

- `cohorts`: facilitator owner, active state and a unique invite code.
- `cohort_members`: learner enrollment, unique per cohort/user; enrollment uses a validated invite RPC.
- `cohort_assignments`: exactly one path, module or lab target, optional deadline, unique target per cohort.
- `cohort_announcements`: facilitator-authored notice visible only to cohort members, the owner and admins.
- `facilitator_content_requests`: request against the facilitator's own lab, visible to its author and admins.
- `automation_outbox`: transactional email events for signup and content moderation, plus idempotently enqueued assignment reminders and weekly cohort digests. Only service-role functions can claim/ack events; private recipient emails are resolved at claim time from Auth.
- Cohort reporting joins membership to learner progress, attempts and solves under RLS; facilitator access never grants access to non-cohort learners.
- `content_review_settings`: singleton review-required/auto-publish policy, configurable by admins. Every submission, approval, rejection and account change is audited.

## Learner activity

- `lesson_progress`: user, lesson, server-recorded elapsed seconds, start/last-seen/completion timestamps, and checkpoint-pass timestamp; unique `(user_id, lesson_id)`. Authenticated clients cannot write the row directly. Completion is an RPC requiring minimum elapsed time, every section acknowledgement, and a passing checkpoint.
- `cohort_module_unlock_overrides`: a facilitator-owned cohort can explicitly unlock a published root week for its members with a recorded reason. Otherwise, a week requires completion of every lesson and solve of every lab in the previous week; lab-attempt/hint triggers enforce the same rule beyond lesson-page navigation.
- `lab_attempts`: user, lab, question, keyed submitted-answer digest, correctness and timestamp. Do not retain raw submissions; database functions serialize submissions per user/lab and enforce a rolling attempt limit.
- `lab_solves`: unique `(user_id, lab_id)`, points awarded and solve timestamp; readable only to the owner, with first-blood time kept on the lab.
- `unlocked_hints`: unique `(user_id, hint_id)`, points spent and unlock timestamp.
- `bookmarks`, `lesson_notes`: user-owned lesson references and notes.
- `badges`, `user_badges`: catalog and unique user awards.
- `ranks`: stable slug/title, minimum available points and ordering; rank is derived from the points ledger.
- `user_streaks`: user and unique UTC activity date; consecutive streak length is derived from activity dates.
- `certificates`: user, path, unique verification token, issued timestamp and storage path.
- `ranks`: point threshold catalog; the current rank is derived from net available points (solve awards minus hint costs), not stored redundantly on profiles.

## Important constraints

Foreign keys cascade only for user-owned disposable activity where appropriate. Published content is readable to authenticated learners; drafts and all answer-key material are instructor/admin-only. Learners can read their own progress, attempts, notes, bookmarks, hint unlocks, solves and certificates; privileged server functions record attempts, solves, hint unlocks and awards. Public certificate verification reveals only the path title, public username and issue time. Direct profile queries expose public username/display name/avatar only; the signed-in user's authorization fields are returned by a self-only RPC. Public leaderboard views should expose only public usernames and aggregate points, not email or private profile fields. Attempt limits are enforced server-side and backed by indexed attempt timestamps; RLS is not a rate limiter. Only service-role functions may store or verify answer material, and they persist salted hashes or encrypted rules rather than plaintext.

## Indexes and uniqueness

Unique slugs are scoped to their parent path/module. Add indexes to all foreign keys used in policies, `(user_id, created_at)` attempt lookups, published ordering columns, and certificate verification tokens. Enforce unique progress, solves, hints, badges and streak-day rows with database constraints, not only application checks. A path certificate is issued only when all published lessons and labs are complete; `(user_id, path_id)` makes issuance idempotent.
