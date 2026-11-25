# Content guide

## Learner outcomes

Teach analysts to preserve context, validate evidence, state uncertainty, and communicate findings. Each lesson introduces one concept, gives a short worked example, and ends with a practical check. Each lab uses only invented hostnames, addresses, identities, indicators and events.

## Course sequence

1. **SOC Foundations:** SOC operations and incident lifecycle; networking; Windows/Linux basics; security fundamentals; log analysis; phishing; SIEM queries; ATT&CK and ticket writing.
2. **SOC Analyst Intermediate:** detection engineering; Windows/Sysmon; network traffic; web triage; threat intelligence; alert triage/shift simulation; incident response; multi-stage capstone.

Each path targets eight modules, three or more lessons per module, and at least 12 (Foundations) or 14 (Intermediate) labs. Labs contain a scenario, objectives, static synthetic dataset, five to ten progressively harder questions, two or three point-costed hints, ATT&CK mappings where relevant, and a solution available only after solve or to authorized staff.

## Authoring checklist

- Explain acronyms on first use; distinguish observed facts from hypotheses.
- Include timestamps/time zones, field meanings, and realistic benign activity alongside suspicious events.
- Ensure all questions are answerable from the supplied data and have deterministic grading.
- Keep answer keys in server-only seed input; do not include them in public dataset manifests, lesson markdown, browser chunks, or API responses.
- Include a safe-use statement. Never use live targets, real credentials, real malware, or real personal data.
- Validate dataset schemas, expected row counts and answer behavior in tests before publishing.
