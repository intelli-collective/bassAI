// S2 (M2): step 3 — upload progress, analysis status and the hand-off to review.
import { Link } from "react-router-dom";
import { ZoneSummary } from "../components/ZoneSummary";
import type { CaptureUpload } from "../hooks/useCaptureUpload";
import type { Zone } from "../lib/zoneQr";

interface Props { zone: Zone; upload: CaptureUpload; onNewWalkthrough: () => void }

export function UploadStep({ zone, upload, onNewWalkthrough }: Props) {
  const { ready, error, status, progress, itemCount, captureId, watchError, busy } = upload;
  const failed = Boolean(error) || status === "failed";

  const title = ready ? "Ready for review" : failed ? "Walkthrough needs attention"
    : status === "processing" ? "Analyzing walkthrough" : "Uploading walkthrough";
  const message = ready
    ? itemCount === undefined ? "The walkthrough is available for supervisor review."
      : `${itemCount} ${itemCount === 1 ? "item is" : "items are"} available for supervisor review.`
    : error || (status === "failed" ? "Analysis did not finish."
      : status === "processing" ? "Analysis is preparing the review items."
        : progress === 100 ? "Upload received. Starting analysis." : `Uploading video · ${progress}%`);

  return (
    <>
      <div className="capture-card capture-status" aria-live="polite" data-state={ready ? "ready" : failed ? "failed" : status ?? "uploading"}>
        <h2>{title}</h2>
        <p>{message}</p>
        {!ready && !failed && status !== "processing" && (
          <progress aria-label="Upload progress" value={progress} max={100} />
        )}
        <ZoneSummary zone={zone} />
        {captureId && <p className="capture-id">Capture ID <code>{captureId}</code></p>}
        {watchError && !ready && <p>Live status is unavailable. Keep this page open for the upload result.</p>}
      </div>

      <div className="capture-actions">
        {ready && captureId && (
          <Link className="capture-button capture-primary" to={`/review?captureId=${encodeURIComponent(captureId)}`}>Open review</Link>
        )}
        {!busy && <button className="capture-button" type="button" onClick={onNewWalkthrough}>New walkthrough</button>}
      </div>
    </>
  );
}
