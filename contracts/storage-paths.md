# C4 Storage paths (owner M2)

| Path | Content |
| --- | --- |
| `projects/{pid}/captures/{cid}/video.mp4` | Uploaded video, 720p |
| `projects/{pid}/captures/{cid}/audio.m4a` | Fallback mode audio |
| `projects/{pid}/captures/{cid}/photos/{n}.jpg` | Fallback mode photos |
| `projects/{pid}/captures/{cid}/frames/{itemId}.jpg` | Evidence frame cut by S2 |
| `projects/{pid}/reports/{reportId}.pdf` | Report PDF from S4 |

Raw videos are deleted after 30 days (lifecycle rule, production). Frames and reports are kept.
