# AI tools used

The submission must list every AI tool used. Add a line when you use a new one.

| Tool | Used for | Who |
| --- | --- | --- |
| Google Gemini (API) | Video and audio understanding, structured output, report text | S1 |
| Google Agent Development Kit (ADK) | Site Analyst, Verifier, Reporter agents | S1 |
| Google Antigravity | Coding environment (bonus screenshot) | All |
| Claude | Planning and project scaffold | Hirusha |
| Claude (Anthropic) | Code and UI for the S4 dashboard, reporter number guard, tests, docs | M4 |
| Claude Code (Anthropic) | S2 capture and platform: zone QR scan, phone recording states, upload and analysis recovery, `/process` fixes (stale items, stuck captures), C5 error envelope, Firebase emulator setup, tests and docs. Every change went through a reviewed pull request | M2 |
| Gemini (in product) | Reporter wording for reports, owner decisions, WhatsApp messages (number-guarded) | M4 |

## How we kept AI output trustworthy

AI drafts and people decide. The supervisor confirms, edits or rejects every item before it becomes an official record, and AI-observed items are never auto-confirmed. Pay is computed by code (days = full days + 0.5 x half days; amount = days x daily rate), never by a model. Gemini only words the reports, owner suggestions and WhatsApp messages. A number guard checks that every number in its text exists in the facts computed by code. If a number is new, the request is retried once and then replaced by text written by code. Every change to an official record is written to an audit log.
