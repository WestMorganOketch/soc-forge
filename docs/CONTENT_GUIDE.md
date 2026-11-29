# Content guide

## Learner outcomes

Teach analysts to preserve context, validate evidence, state uncertainty, and communicate findings. Each lesson introduces one concept, gives a short worked example, and ends with a practical check. Each lab uses only invented hostnames, addresses, identities, indicators and events.

## Course sequence

1. **SOC Foundations:** SOC operations and incident lifecycle; networking; Windows/Linux basics; security fundamentals; log analysis; phishing; SIEM queries; ATT&CK and ticket writing.
2. **SOC Analyst Intermediate:** detection engineering; Windows/Sysmon; network traffic; web triage; threat intelligence; alert triage/shift simulation; incident response; multi-stage capstone.

Each path targets week/module roots with nested sub-modules, three or more lessons per module, and at least 12 (Foundations) or 14 (Intermediate) labs. Labs contain a scenario, objectives, static synthetic dataset, five to ten progressively harder questions, two or three point-costed hints, ATT&CK mappings where relevant, and a solution available only after solve or to authorized staff. A lesson's Markdown headings form its sections; learners acknowledge each section as it enters view, accrue elapsed time through server-side timestamps, and must pass a server-graded checkpoint (70% or higher) before completion. New lessons receive a safe default checkpoint; the repository seed replaces it with authored checkpoint content and stores the correct option only as a salted hash.

The versioned catalog is `scripts/course-content.ts`; `npm run seed` idempotently publishes it and uploads each generated synthetic event dataset under its path/module/lab. It contains eight modules and at least 24 authored lessons in each path, 12 Foundation catalog labs plus the original authentication starter lab, and 14 Intermediate labs. Each catalog lab has six graded investigation questions, two hints, a gated write-up, and five UTC-stamped records with routine, indicator, supporting, and benign context. All network indicators use RFC 5737 documentation ranges. Question rules are sent only to the server-side `store_lab_answer` function; they are not included in the learner-facing dataset.

The browser workbench reads only the current lab's synthetic dataset. Its SIEM console uses locally served DuckDB-WASM assets and a restricted SPL-style pipeline (`search`, `where`, `stats count by`, `sort`, `head`, `table`, `timechart-lite`, and `rex-lite`); it compiles validated fields and literals into read-only SQL with a 100-row maximum. It does not expose arbitrary SQL or send evidence to a third party. Email analysis accepts pasted synthetic headers, the static viewer accepts bounded text rather than executable files, SHA-256 is calculated over that UTF-8 text, and CVSS v3.1 scores are estimates from selected base metrics. None of these tools contacts reputation services or arbitrary targets. The Intermediate capstone lab is configured for a private cohort artifact submission.

## Authoring checklist

- Explain acronyms on first use; distinguish observed facts from hypotheses.
- Include timestamps/time zones, field meanings, and realistic benign activity alongside suspicious events.
- Ensure all questions are answerable from the supplied data and have deterministic grading.
- Keep answer keys in server-only seed input; do not include them in public dataset manifests, lesson markdown, browser chunks, or API responses.
- Include a safe-use statement. Never use live targets, real credentials, real malware, or real personal data.
- Validate dataset schemas, expected row counts and answer behavior in tests before publishing.
- Mark deliverable labs as requiring an artifact submission and assign them to the learner's cohort. Learners may submit bounded UTF-8 text/Markdown or one PDF/PNG/JPEG file (10 MB maximum); reviewers return a 0–100 score, feedback, and either a reviewed or revision-requested outcome. These are private learner artifacts, not canonical lab answer material.
