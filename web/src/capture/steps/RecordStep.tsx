// S2 (M2): step 2 — record (or choose) the narrated walkthrough, preview, retake.
import { ZoneSummary } from "../components/ZoneSummary";
import type { WalkthroughRecorder } from "../hooks/useWalkthroughRecorder";
import type { Zone } from "../lib/zoneQr";

interface Props {
  zone: Zone;
  recorder: WalkthroughRecorder;
  onChangeZone: () => void;
  onUpload: () => void;
  /** Upload error raised before a capture exists (for example, an unknown zone). */
  uploadError?: string;
}

export function RecordStep({ zone, recorder, onChangeZone, onUpload, uploadError }: Props) {
  const idle = recorder.state === "idle";
  return (
    <>
      <div className="capture-grid">
        <div>
          <div className="capture-media">
            {recorder.clip
              ? <video src={recorder.previewUrl} controls playsInline aria-label="Walkthrough preview" />
              : <video ref={recorder.videoRef} autoPlay muted playsInline aria-label="Camera preview" />}
            {!recorder.clip && idle &&
              <div className="capture-camera"><CameraIcon /><span>Camera preview</span></div>}
            {recorder.state === "recording" && <span className="capture-recording">● Recording</span>}
          </div>
          <p className="capture-caption">{recorder.clip ? "Check the audio and defect shots."
            : "Narrate in Sinhala or Singlish. Pause briefly when you show a defect."}</p>
        </div>
        <aside className="capture-card capture-details">
          <h2>Walkthrough details</h2>
          <ZoneSummary zone={zone} onChange={idle && !recorder.clip ? onChangeZone : undefined} />
          <p>Recommended length 1–3 minutes</p>
        </aside>
      </div>

      {(recorder.error || uploadError) && <p className="capture-error" role="alert">{recorder.error || uploadError}</p>}

      <div className="capture-actions">
        {recorder.clip ? (
          <>
            <button className="capture-button capture-primary" type="button" onClick={onUpload}>Upload walkthrough</button>
            <button className="capture-button" type="button" onClick={recorder.clear}>Retake</button>
          </>
        ) : (
          <>
            {recorder.state === "recording"
              ? <button className="capture-button capture-primary" type="button" onClick={recorder.stop}>Stop recording</button>
              : <button className="capture-button capture-primary" type="button" onClick={() => void recorder.start()}
                disabled={recorder.state === "starting"}>{recorder.state === "starting" ? "Opening camera…" : "Start recording"}</button>}
            {idle && (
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
    </>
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
