// S2 (M2): step 2 — record the narrated walkthrough, preview it, retake or upload.
// Browsers that cannot record MP4 (and denied cameras) use the phone's camera app.
import { VideoFileButton } from "../components/VideoFileButton";
import { ZoneSummary } from "../components/ZoneSummary";
import type { WalkthroughRecorder } from "../hooks/useWalkthroughRecorder";
import { formatDuration, formatSize, MAX_RECORDING_SECONDS, RECOMMENDED_MAX_SECONDS } from "../lib/recording";
import type { Zone } from "../lib/zoneQr";

interface Props {
  zone: Zone;
  recorder: WalkthroughRecorder;
  /** Omit when the zone is fixed (finishing an existing capture). */
  onChangeZone?: () => void;
  onUpload: () => void;
  /** Upload error raised before a capture exists (for example, an unknown zone). */
  uploadError?: string;
}

export function RecordStep({ zone, recorder, onChangeZone, onUpload, uploadError }: Props) {
  const { state, clip, canRecord, problem, elapsed } = recorder;
  const idle = state === "idle";
  const recording = state === "recording";
  const longClip = recording && elapsed >= RECOMMENDED_MAX_SECONDS;
  const message = recorder.error || uploadError;

  return (
    <>
      <div className="capture-grid">
        <div>
          <div className="capture-media">
            {clip
              ? <video src={recorder.previewUrl} controls playsInline aria-label="Walkthrough preview" />
              : <video ref={recorder.videoRef} autoPlay muted playsInline aria-label="Camera preview" />}
            {!clip && idle && (
              <div className="capture-camera">
                <CameraIcon />
                <span>{canRecord ? "Camera preview" : "Record with your phone's camera app"}</span>
              </div>
            )}
            {recording && (
              <span className="capture-recording" role="timer" aria-live="off">
                ● Recording <span className="capture-timer">{formatDuration(elapsed)}</span>
              </span>
            )}
          </div>
          <p className="capture-caption">{clip ? "Check the audio and defect shots before uploading."
            : "Narrate in Sinhala or Singlish. Pause briefly when you show a defect."}</p>
          {longClip && (
            <p className="capture-hint" role="status">
              Past 3 minutes. Wrap up soon; recording stops at {formatDuration(MAX_RECORDING_SECONDS)}.
            </p>
          )}
          {recorder.noAudio && (recording || clip) && (
            <p className="capture-hint" role="status">No microphone was found, so your narration is not being recorded.</p>
          )}
        </div>
        <aside className="capture-card capture-details">
          <h2>Walkthrough details</h2>
          <ZoneSummary zone={zone} onChange={idle && !clip ? onChangeZone : undefined} />
          {clip
            ? <p>Clip ready · {formatSize(clip.size)}{elapsed > 0 ? ` · ${formatDuration(elapsed)}` : ""}</p>
            : <p>Recommended length 1–3 minutes</p>}
        </aside>
      </div>

      {message && <p className="capture-error" role="alert">{message}</p>}

      <div className="capture-actions">
        {clip ? (
          <>
            <button className="capture-button capture-primary" type="button" onClick={onUpload}>Upload walkthrough</button>
            <button className="capture-button" type="button" onClick={recorder.clear}>Retake</button>
          </>
        ) : recording ? (
          <button className="capture-button capture-primary" type="button" onClick={recorder.stop}>Stop recording</button>
        ) : canRecord && problem !== "unsupported" ? (
          <>
            <button className="capture-button capture-primary" type="button" onClick={() => void recorder.start()}
              disabled={state === "starting"}>
              {state === "starting" ? "Opening camera…" : problem ? "Try again" : "Start recording"}
            </button>
            {idle && <VideoFileButton label="Use camera app" camera onFile={recorder.selectClip} />}
            {idle && <VideoFileButton label="Choose file" onFile={recorder.selectClip} />}
          </>
        ) : (
          <>
            <VideoFileButton label="Record with camera app" camera primary onFile={recorder.selectClip} />
            <VideoFileButton label="Choose file" onFile={recorder.selectClip} />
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
