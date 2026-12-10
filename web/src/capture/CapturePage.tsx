// S2 (M2): supervisor walkthrough capture — zone -> record -> upload.
// The page only decides which step shows; each step owns its own UI.
//   lib/       pure helpers (zone QR parsing)
//   services/  Firebase and C5 calls
//   hooks/     state: zones, recorder, upload
//   steps/     one component per step;  components/  shared pieces
import { useState } from "react";
import { Link } from "react-router-dom";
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

export default function CapturePage() {
  const zones = useProjectZones();
  const recorder = useWalkthroughRecorder();
  const upload = useCaptureUpload();
  const [zone, setZone] = useState<Zone>();

  const step = !zone ? 1 : upload.started ? 3 : 2;
  const [title, intro] = step === 2 && recorder.clip
    ? ["Preview walkthrough", "Check the clip before you upload it."]
    : HEADINGS[step];

  function startOver() {
    recorder.clear();
    upload.reset();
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
        <RecordStep zone={zone} recorder={recorder} onChangeZone={() => setZone(undefined)}
          uploadError={upload.error}
          onUpload={() => { if (recorder.clip) void upload.upload(zone.id, recorder.clip); }} />
      )}
      {step === 3 && zone && <UploadStep zone={zone} upload={upload} onNewWalkthrough={startOver} />}
    </section>
  );
}
