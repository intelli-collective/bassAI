# Screens, routes, and states

Use the [Figma role pages](https://www.figma.com/design/F4LEuulVjgyofou5PEks6a/SiteBaas---Role-based-UI?node-id=0-258), [C3 Firestore model](../../contracts/firestore-model.md), [C5 API](../../contracts/api.md), and [C6 roles](../../contracts/roles.md) together. The current [router](../../web/src/App.tsx) has `/`, `/capture/*`, `/review/*`, `/admin/*`, and `/dashboard/*`. The examples below suggest child routes inside those groups. Implement step, dialog, filter, and failure frames as UI states where they can share a route.

| Figma area | Web entry and owner | Demo implementation |
| --- | --- | --- |
| Shared — Account & access | `AuthGate`, S2 | Style the working email/password sign-in and sign-out. Profile, Google sign-in, session-expired screen, and reset flow are additional UI. Password recovery needs Firebase action handling and configuration |
| Shared — Project selection | Shared shell, S2 | Show the seeded project from `VITE_PROJECT_ID` or the default `demo`. Project listing and switching need project discovery and active project handling beyond the existing app configuration |
| Supervisor | `/capture` S2, `/review/:captureId` S3 | Site walk, upload, analysis and human review. Keep weekly pay generation under authorized engineer/admin actions |
| Engineer | `/dashboard/diary`, `/dashboard/defects/:defectId`, S4 | Diary, date/zone filtering, defect detail, print/PDF, pay and worker message outputs |
| Owner | `/dashboard/progress`, S4 | Progress, report summaries, defects and alerts. Keep worker pay details and capture evidence outside this view under current rules |
| Site Admin | `/admin`, S4 UI with S3 data/rules | Maps to C6 `admin`. Zones and QR, roster/rates, equipment and team membership are project-level setup. Seed for the demo |
| Company Admin | Future | Company portfolio, creating/archiving projects and assigning site admins require a company-level role and backend contract |

## Capture and review

1. Read project zones. Parse `baas:{pid}:{zoneId}` and check it against the active project. Show permission denied, invalid QR, record, preview, upload progress, and recoverable failure states.
2. Create the capture and upload to the C4 path. Save `videoPath` before `POST /captures/{pid}/{cid}/process`. Watch the capture doc for `uploaded`, `processing`, `ready`, `failed` or `confirmed`. Open review with the capture ID when the capture is ready.
3. Read the items under `projects/{pid}/captures/{cid}/items` and resolve `framePath` from Storage where available. Group by defects, attendance, work and tasks. Preserve the other C2 item types (materials and equipment) and distinguish AI-observed items. Keep them pending until human confirmation, and keep AI-observed safety conditions separate from named workers.
4. Use the seeded/project roster at `projects/{pid}/workers` for attendance labels and correction choices. AI attendance is a draft keyed by worker ID. After review, `POST /captures/{pid}/{cid}/confirm` with the reviewed item IDs, decisions, and any `editedData`. Official attendance comes from the `attendance` collection after confirmation.

## Diary, defects, and outputs

- **Engineer diary** — Use confirmed captures and reviewed values for the selected date. Connect report generation to `POST /projects/{pid}/reports` and read the report by returned ID. Correct the report's reviewed-item data source before treating generated text as approved. Use the rendered report with browser print for PDF while `pdfPath` stays null.
- **Defects** — Read the project `defects` collection, with `open` and `fixed` official statuses. The Figma “Not visible” view represents the previous-defect observation `not_visible` in the analysis schema. It needs a reviewed-item query or further product work to become a filter. Compare evidence only when the relevant photos exist and the role has Storage access.
- **Weekly pay** — C5 builds the sheet with `POST /projects/{pid}/paysheet?week=YYYY-MM-DD`, using confirmed attendance and rates. Current API and Firestore allow engineer/admin generation and row access. Keep the Figma supervisor weekly-pay table out of the live demo under current permissions.
- **WhatsApp preview** — Use `GET /projects/{pid}/workers/{wid}/message?week=YYYY-MM-DD` where authorized. Render the returned text and open the returned link on explicit action.
- **Owner progress** — Use the owner report and authorized progress data. Without access to capture Storage, present a summary or an evidence-unavailable state.

## Fixture walkthrough

With `MOCK_AI=true` and demo membership seeded, follow sign-in → valid zone → capture → processing → review with an edited and rejected item → confirmed → diary → print/PDF → pay and WhatsApp. Check invalid QR, failed upload/analysis, missing frames, and the owner restriction on worker pay data. See [onboarding](../ONBOARDING.md) for setup and [integration](../INTEGRATION.md) for pass criteria.
