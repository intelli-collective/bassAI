# C6 Roles (owner M3)

Stored in `projects/{pid}.members[uid]`. Checked in `firestore.rules` and in `api/common/auth.py`.

| Role | Can |
| --- | --- |
| `admin` (project manager) | Everything below; setup (zones, roster, rates, equipment, users); unlock confirmed records |
| `engineer` | Read all project data; generate reports; approve the diary |
| `supervisor` | Create captures; review and confirm items in their captures; read workers and zones |
| `owner` | Read reports, defects, alerts and progress; not per-worker pay rows |
