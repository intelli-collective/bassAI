import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CaptureStatus } from "../shared/types";
import { uploadWalkthrough, watchCapture } from "./captureService";
import { useWalkthroughRecorder } from "./useWalkthroughRecorder";
import "./capture.css";

export default function CapturePage() {
  const recorder = useWalkthroughRecorder();
  const [zoneId, setZoneId] = useState("Z-01");
  const [captureId, setCaptureId] = useState<string>();
  const [status, setStatus] = useState<CaptureStatus>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [itemCount, setItemCount] = useState<number>();
  const [error, setError] = useState("");
  const [watchError, setWatchError] = useState(false);
  const submitting = useRef(false);
  const ready = itemCount !== undefined || status === "ready" || status === "confirmed";
  const showStatus = busy || Boolean(captureId);
  const currentStep = showStatus || recorder.clip ? 3 : 2;
  const heading = showStatus ? "Upload status" : recorder.clip ? "Preview walkthrough" : "Record your walkthrough";

  useEffect(() => {
    if (!captureId) return;
    return watchCapture(captureId, setStatus, () => setWatchError(true));
  }, [captureId]);

  async function upload() {
    if (submitting.current || !recorder.clip || !zoneId.trim()) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await uploadWalkthrough(zoneId.trim(), recorder.clip, {
        onCapture: setCaptureId,
        onProgress: setProgress,
      });
      setStatus(result.status);
      setItemCount(result.itemCount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload the walkthrough.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function reset() {
    recorder.clear();
    setCaptureId(undefined);
    setStatus(undefined);
    setProgress(0);
    setItemCount(undefined);
    setError("");
    setWatchError(false);
  }

  return (
    <section className="capture-workspace" aria-labelledby="capture-heading">
      <Link className="capture-back" to="/">← Back to site</Link>
      <header className="capture-heading">
        <h1 id="capture-heading">{heading}</h1>
        <p>Capture a site walk and send it for review.</p>
      </header>

      <ol className="capture-steps" aria-label="Walkthrough steps">
        {["Site zone", "Record", "Upload"].map((step, index) => (
          <li key={step} aria-current={currentStep === index + 1 ? "step" : undefined}
            data-complete={currentStep > index + 1}>{index + 1} {step}</li>
        ))}
      </ol>

      {showStatus ? (
        <div className="capture-card capture-status" aria-live="polite">
          <h2>{ready ? "Ready for review" : error || status === "failed" ? "Walkthrough needs attention"
            : status === "processing" ? "Analyzing walkthrough" : "Uploading walkthrough"}</h2>
          <p>{ready
            ? itemCount === undefined ? "The walkthrough is available for supervisor review."
              : `${itemCount} ${itemCount === 1 ? "item is" : "items are"} available for supervisor review.`
            : error || (status === "failed" ? "Analysis did not finish."
              : status === "processing" ? "Analysis is preparing the review items."
                : progress === 100 ? "Upload received. Starting analysis." : `Uploading video · ${progress}%`)}</p>
          {!ready && !error && status !== "failed" && status !== "processing" && (
            <progress aria-label="Upload progress" value={progress} max={100} />
          )}
          {captureId && <p className="capture-id">Capture ID <code>{captureId}</code></p>}
          {watchError && !ready && <p>Live status is unavailable. Keep this page open for the upload result.</p>}
        </div>
      ) : (
        <div className="capture-grid">
          <div>
            <div className="capture-media">
              {recorder.clip
                ? <video src={recorder.previewUrl} controls playsInline aria-label="Walkthrough preview" />
                : <video ref={recorder.videoRef} autoPlay muted playsInline aria-label="Camera preview" />}
              {!recorder.clip && recorder.state === "idle" &&
                <div className="capture-camera"><CameraIcon /><span>Camera preview</span></div>}
              {recorder.state === "recording" && <span className="capture-recording">● Recording</span>}
            </div>
            <p className="capture-caption">{recorder.clip ? "Check the audio and defect shots."
              : "Narrate in Sinhala or Singlish. Pause briefly when you show a defect."}</p>
          </div>
          <aside className="capture-card capture-details">
            <h2>Walkthrough details</h2>
            <label htmlFor="capture-zone">Site zone</label>
            <input id="capture-zone" value={zoneId} onChange={(event) => setZoneId(event.target.value)}
              disabled={recorder.state !== "idle"} required />
            <p>Recommended length 1–3 minutes</p>
          </aside>
        </div>
      )}

      {!showStatus && (recorder.error || error) && <p className="capture-error" role="alert">{recorder.error || error}</p>}

      <div className="capture-actions">
        {showStatus ? (
          <>
            {ready && <Link className="capture-button capture-primary" to={`/review?captureId=${encodeURIComponent(captureId ?? "")}`}>Open review</Link>}
            {!busy && <button className="capture-button" type="button" onClick={reset}>New walkthrough</button>}
          </>
        ) : recorder.clip ? (
          <>
            <button className="capture-button capture-primary" type="button" onClick={() => void upload()}
              disabled={!zoneId.trim()}>Upload walkthrough</button>
            <button className="capture-button" type="button" onClick={recorder.clear}>Retake</button>
          </>
        ) : (
          <>
            {recorder.state === "recording"
              ? <button className="capture-button capture-primary" type="button" onClick={recorder.stop}>Stop recording</button>
              : <button className="capture-button capture-primary" type="button" onClick={() => void recorder.start()}
                disabled={recorder.state === "starting"}>{recorder.state === "starting" ? "Opening camera…" : "Start recording"}</button>}
            {recorder.state === "idle" && (
              <label className="capture-button capture-picker">
                Choose MP4
                <input type="file" accept="video/mp4,.mp4" onChange={(event) => {
                  if (event.target.files?.[0]) recorder.selectClip(event.target.files[0]);
                  event.target.value = "";
                }} />
              </label>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function CameraIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2.5" y="5.5" width="13" height="13" rx="2" />
      <path d="m15.5 9 6-3v12l-6-3" strokeLinejoin="round" />
    </svg>
  );
}
