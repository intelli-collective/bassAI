# S2 device test plan (Slice 6)

Run on **two Android phones** (Chrome) and **one laptop** against the shared deployment, over **https**. Use a seeded supervisor account and the printed zone QR codes from Project setup. Keep DevTools (remote debugging for phones) open and note any console error.

## Cases

| # | Case | Steps | Pass when |
| --- | --- | --- | --- |
| 1 | Valid QR | Scan a zone code from this project | Zone name shows; Record step opens |
| 2 | Wrong-project QR | Scan `baas:other:Z-01` | "belongs to another project"; scanner keeps running |
| 3 | Unknown zone | Scan `baas:{pid}:Z-99` | "not set up on the project" |
| 4 | Camera denied | Block the camera, tap Scan / Start recording | Clear message; manual zone list and camera-app option work |
| 5 | Record and preview | Record 1–2 min narrated clip, stop | Preview plays with audio; size and duration shown |
| 6 | Retake | Retake from preview | Back to the camera; no upload made |
| 7 | Camera-app fallback | "Use camera app" / "Record with camera app" | Phone camera opens; returned MP4 previews |
| 8 | Upload to ready | Upload a clip | Progress, then Analyzing, then Ready; Open review lists items with frames |
| 9 | Weak signal | Switch Wi-Fi off mid-upload, then mobile data on | Offline notice; upload resumes and finishes; one capture only |
| 10 | Upload failure | Stay offline until it fails | "Upload did not finish"; Retry upload finishes the same capture ID |
| 11 | Refresh while analyzing | Reload during Analyzing | Same capture ID reopens with its zone and live status |
| 12 | Analysis failure | Stop the API (or force an engine error), then retry | "Analysis did not finish"; Retry analysis reaches Ready on the same capture |
| 13 | Double tap | Tap Upload twice quickly | One capture in Firestore |
| 14 | Evidence | Open review for a timestamped defect | Frame JPEG loads; source badge and `pending` shown |

## Results

| Device and browser | Cases passed | Failed cases and capture IDs | Console errors | Tester and date |
| --- | --- | --- | --- | --- |
| Android phone 1 | | | | |
| Android phone 2 | | | | |
| Laptop | | | | |
