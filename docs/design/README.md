# Frontend design handoff

[Baas.ai role-based Figma](https://www.figma.com/design/F4LEuulVjgyofou5PEks6a/SiteBaas---Role-based-UI?node-id=0-258) covers desktop and mobile. Start with [Foundations and components](FOUNDATIONS.md) for UI implementation, then use [Screens, routes, and states](SCREENS.md) to wire them up. The Figma file uses the SiteBaas name. This checkout uses Baas.ai in its README and sign-in UI. Keep the repo name in app copy until the team settles on one product name.

## Repository snapshot

Inspected local `main` at `5ae0d8c` on 2026-12-07. The checked-out branch matched the locally recorded `origin/main` and had a clean working tree before this handoff. The stage is **starter foundation with partial feature code**. [Integration](../INTEGRATION.md) records no completed gates, and the [slice status files](../status/) report starter setup. The table reflects source inspection. Build, deployment, emulator, and live AI results were not verified.

| Area | In the checkout | What remains |
| --- | --- | --- |
| Contracts and infrastructure | C1–C6, analysis schema and generated types, mock fixtures, seed, Firebase and Storage rules, Cloud Run Dockerfile, CI build/test workflow | Verify the seeded sign-in and shared deploy |
| S1 Engine | Fixture-backed mock engine, Gemini analyst pipeline, schema validation and basic verifier | ADK orchestration, richer defect comparison, merge and evaluation |
| S2 Capture/platform | React, Vite, TypeScript, Tailwind CSS, Firebase, React Router, basic email/password auth and sign-out, recording, resumable upload, live status listener, process and alerts handlers | QR scanning, preview and retry, role-aware shell and capture-to-review handoff. Persist the uploaded `videoPath` before calling process and resolve the recorder MIME type versus the `video.mp4` contract |
| S3 Records | Confirm and paysheet handlers, audit helper, seeded project roles and Firestore rules | Review UI and integration, record workflow verification |
| S4 Dashboard, outputs and setup | Dashboard and admin route shells, report and WhatsApp handlers | Diary, defects, owner summary and setup screens. Report generation still uses raw analysis from confirmed captures, `pdfPath` is null, and WhatsApp task text has no task data yet |

## Demo build order

1. Stabilize demo sign-in, seeded project membership and capture handoff with `MOCK_AI=true`.
2. Build the supervisor review against ready fixture items, then connect confirmation and check resulting records.
3. Build the engineer diary and defects, owner summary, printable report, weekly pay and WhatsApp outputs around the confirmed records. Use seed data for P0 admin setup.
4. Verify the P0 chain in [Integration](../INTEGRATION.md) before extending P1. Project switching and company management in Figma sit outside the current demo contract.

[Project scope](../PROJECT.md) sets priorities. [Contracts](../../contracts/README.md) define payloads and roles. [AGENTS.md](../../AGENTS.md) controls file ownership and shared changes.
