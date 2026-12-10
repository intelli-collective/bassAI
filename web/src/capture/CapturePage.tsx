// S2 (M2): supervisor walkthrough capture — zone -> record -> upload.
// The page only decides which step shows; each step owns its own UI.
//   lib/       pure helpers (zone QR, recording formats)
//   services/  Firebase and C5 calls
//   hooks/     state: zones, recorder, upload and recovery
//   steps/     one component per step;  components/  shared pieces
//
// The capture ID is kept in the URL (`/capture?captureId=`), so a refresh or a
// link from "My walks" reopens the same capture instead of starting a new one.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { StepIndicator } from "./components/StepIndicator";
import { useCaptureUpload } from "./hooks/useCaptureUpload";
import { useProjectZones } from "./hooks/useProjectZones";
import { useWalkthroughRecorder } from "./hooks/useWalkthroughRecorder";
import type { Zone } from "./lib/zoneQr";
import { RecordStep } from "./steps/RecordStep";
import { UploadStep } from "./steps/UploadStep";
import { ZoneStep } from "./steps/ZoneStep";
import "./capture.css";

const HEADINGS = {
  1: ["Scan the site zone", "Scan the zone's QR code so the walkthrough is filed in the right place."],
  2: ["Record your walkthrough", "Capture a site walk and send it for review."],
  3: ["Upload status", "Your walkthrough is on its way to review."],
} as const;

const validId = (id: string | null) => (id && /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : undefined);

export default function CapturePage() {
  const [params, setParams] = useSearchParams();
  const zones = useProjectZones();
  const recorder = useWalkthroughRecorder();
  const upload = useCaptureUpload(validId(params.get("captureId")));
  const [zone, setZone] = useState<Zone>();
  const [recordingAgain, setRecordingAgain] = useState(false);

  // Keep the URL in step with the capture being worked on.
  useEffect(() => {
    const current = params.get("captureId") ?? undefined;
    if (current === upload.captureId) return;
    setParams(upload.captureId ? { captureId: upload.captureId } : {}, { replace: true });
  }, [upload.captureId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A reopened capture brings its own zone.
  const captureZoneId = upload.capture?.zoneId;
  useEffect(() => {
    if (!captureZoneId || zone?.id === captureZoneId || zones.loading) return;
    setZone(zones.zones.find((z) => z.id === captureZoneId) ?? { id: captureZoneId, name: captureZoneId });
  }, [captureZoneId, zones.loading, zones.zones, zone?.id]);

  const step = upload.started && !recordingAgain ? 3 : zone ? 2 : 1;
  const [title, intro] = step === 2 && recorder.clip
    ? ["Preview walkthrough", "Check the clip before you upload it."]
    : HEADINGS[step];

  function sendClip() {
    if (!zone || !recorder.clip) return;
    setRecordingAgain(false);
    void upload.upload(zone.id, recorder.clip);
  }

  function recordAgain() {
    recorder.clear();
    setRecordingAgain(true); // same capture ID: the next upload finishes it
  }

  function startOver() {
    recorder.clear();
    upload.reset();
    setRecordingAgain(false);
  }

  return (
    <section className="capture-workspace" aria-labelledby="capture-heading">
      <Link className="capture-back" to="/">← Back to site</Link>
      <header className="capture-heading">
        <h1 id="capture-heading">{title}</h1>
        <p>{intro}</p>
      </header>
      <StepIndicator current={step} />

      {step === 1 && <ZoneStep zones={zones} onConfirm={setZone} />}
      {step === 2 && zone && (
        <RecordStep zone={zone} recorder={recorder} uploadError={upload.captureId ? undefined : upload.error} onUpload={sendClip}
          onChangeZone={recordingAgain ? undefined : () => setZone(undefined)} />
      )}
      {step === 3 && (
        <UploadStep zone={zone} upload={upload} hasClip={Boolean(recorder.clip)}
          onRetryUpload={sendClip} onRecordAgain={recordAgain} onNewWalkthrough={startOver} />
      )}
    </section>
  );
}
