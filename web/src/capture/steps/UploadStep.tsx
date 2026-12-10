// S2 (M2): step 3 — upload progress, analysis status, recovery and the hand-off to review.
// Every failure keeps the same capture ID and offers one clear next action.
import { Link } from "react-router-dom";
import { ZoneSummary } from "../components/ZoneSummary";
import type { CapturePhase, CaptureUpload, Stage } from "../hooks/useCaptureUpload";
import type { Zone } from "../lib/zoneQr";

interface Props {
  zone?: Zone;
  upload: CaptureUpload;
  /** The recorded clip is still in memory, so the upload can be retried as is. */
  hasClip: boolean;
  onRetryUpload: () => void;
  onRecordAgain: () => void;
  onNewWalkthrough: () => void;
}

const WORKING: Record<Exclude<Stage, "idle" | "analyzing">, string> = {
  creating: "Preparing the upload…",
  uploading: "Uploading video",
  saving: "Upload received. Starting analysis…",
};

type Tone = "progress" | "ready" | "attention";
const COPY: Record<Exclude<CapturePhase, "working">, { title: string; text: string; tone: Tone }> = {
  loading: { title: "Opening walkthrough", text: "Loading the latest status…", tone: "progress" },
  missing: { title: "Walkthrough not found", text: "This walkthrough could not be opened. It may belong to another supervisor or have been removed.", tone: "attention" },
  "upload-failed": { title: "Upload did not finish", text: "The video did not reach the server.", tone: "attention" },
  analyzing: { title: "Analyzing walkthrough", text: "Preparing the review items. This can take a few minutes. You can leave this page and come back; the status is saved.", tone: "progress" },
  stuck: { title: "Analysis is taking too long", text: "The analysis stopped responding. Retry it; your video is saved.", tone: "attention" },
  "analysis-failed": { title: "Analysis did not finish", text: "Your video is saved. Retry the analysis.", tone: "attention" },
  ready: { title: "Ready for review", text: "The walkthrough is available for supervisor review.", tone: "ready" },
};

export function UploadStep({ zone, upload, hasClip, onRetryUpload, onRecordAgain, onNewWalkthrough }: Props) {
  const { phase, stage, progress, itemCount, captureId, message, online, watchError } = upload;
  const busy = stage !== "idle";

  const copy = phase === "working"
    ? { title: "Uploading walkthrough", text: stage === "uploading" ? `${WORKING.uploading} · ${progress}%` : WORKING[stage as keyof typeof WORKING] ?? "", tone: "progress" as Tone }
    : COPY[phase];
  const text = phase === "ready" && itemCount !== undefined
    ? `${itemCount} ${itemCount === 1 ? "item is" : "items are"} available for supervisor review.`
    : copy.text;

  return (
    <>
      <div className="capture-card capture-status" aria-live="polite" data-tone={copy.tone}>
        <h2>{copy.title}</h2>
        <p>{text}</p>
        {message && phase !== "ready" && <p className="capture-error" role="alert">{message}</p>}

        {stage === "uploading" && <progress aria-label="Upload progress" value={progress} max={100} />}
        {(phase === "analyzing" || stage === "saving" || stage === "creating") && (
          <progress aria-label="Analysis in progress" className="capture-indeterminate" />
        )}
        {stage === "uploading" && !online && (
          <p className="capture-hint" role="status">No connection. The upload resumes by itself when the signal returns.</p>
        )}
        {watchError && phase !== "missing" && phase !== "ready" && (
          <p className="capture-hint" role="status">Live status is unavailable. Keep this page open for the result.</p>
        )}

        {zone && <ZoneSummary zone={zone} />}
        {captureId && <p className="capture-id">Capture ID <code>{captureId}</code></p>}
      </div>

      <div className="capture-actions">
        {phase === "ready" && captureId && (
          <Link className="capture-button capture-primary" to={`/review?captureId=${encodeURIComponent(captureId)}`}>Open review</Link>
        )}
        {phase === "upload-failed" && (hasClip
          ? <button className="capture-button capture-primary" type="button" disabled={busy} onClick={onRetryUpload}>Retry upload</button>
          : <button className="capture-button capture-primary" type="button" disabled={busy} onClick={onRecordAgain}>Record again</button>)}
        {phase === "upload-failed" && hasClip && (
          <button className="capture-button" type="button" disabled={busy} onClick={onRecordAgain}>Record again</button>
        )}
        {(phase === "analysis-failed" || phase === "stuck") && (
          <button className="capture-button capture-primary" type="button" disabled={busy}
            onClick={() => void upload.retryAnalysis()}>Retry analysis</button>
        )}
        {!busy && <button className="capture-button" type="button" onClick={onNewWalkthrough}>New walkthrough</button>}
      </div>
    </>
  );
}
