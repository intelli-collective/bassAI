// S2 (M2): step 1 — confirm the site zone by scanning its QR code.
// Every failure has a recovery: scan again, or choose the zone from the list.
import { useState } from "react";
import { PROJECT_ID } from "../../shared/firebase";
import { QrScanner, SCANNER_MESSAGES, type ScannerProblem } from "../components/QrScanner";
import type { ZonesState } from "../hooks/useProjectZones";
import { resolveZoneQr, ZONE_QR_MESSAGES, type Zone } from "../lib/zoneQr";

interface Props {
  zones: ZonesState;
  onConfirm: (zone: Zone) => void;
}

export function ZoneStep({ zones, onConfirm }: Props) {
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState("");
  const [manualId, setManualId] = useState("");

  function handleScan(text: string) {
    const result = resolveZoneQr(text, PROJECT_ID, zones.zones);
    if (result.ok) {
      setScanning(false);
      setProblem("");
      onConfirm(result.zone);
    } else {
      setProblem(ZONE_QR_MESSAGES[result.problem]); // keep scanning for the right code
    }
  }

  function handleProblem(kind: ScannerProblem) {
    setScanning(false);
    setProblem(SCANNER_MESSAGES[kind]);
  }

  function chooseManual() {
    const zone = zones.zones.find((z) => z.id === manualId);
    if (zone) onConfirm(zone);
  }

  if (zones.loading) {
    return <div className="capture-card" role="status"><p>Loading site zones…</p></div>;
  }
  if (zones.error) {
    return <div className="capture-card capture-alert" role="alert"><p>{zones.error}</p></div>;
  }
  if (zones.zones.length === 0) {
    return (
      <div className="capture-card capture-alert" role="alert">
        <h2>No zones on this project yet</h2>
        <p>Ask the project admin to add site zones and print their QR codes.</p>
      </div>
    );
  }

  return (
    <div className="capture-grid">
      <div>
        <div className="capture-media capture-scan-frame">
          {scanning
            ? <QrScanner onScan={handleScan} onProblem={handleProblem} />
            : (
              <div className="capture-camera">
                <QrIcon />
                <span>Point the camera at the zone's QR code</span>
              </div>
            )}
        </div>
        <p className="capture-caption">The code is posted at the entrance of each zone.</p>
        {problem && <p className="capture-error" role="alert">{problem}</p>}
        <div className="capture-actions capture-actions-inline">
          {scanning
            ? <button className="capture-button" type="button" onClick={() => setScanning(false)}>Stop scanning</button>
            : (
              <button className="capture-button capture-primary" type="button"
                onClick={() => { setProblem(""); setScanning(true); }}>
                {problem ? "Scan again" : "Scan zone QR"}
              </button>
            )}
        </div>
      </div>

      <aside className="capture-card capture-details">
        <h2>Can't scan?</h2>
        <p>Choose the zone you are walking.</p>
        <label htmlFor="capture-zone">Site zone</label>
        <select id="capture-zone" value={manualId} onChange={(e) => setManualId(e.target.value)}>
          <option value="">Select a zone</option>
          {zones.zones.map((z) => <option key={z.id} value={z.id}>{z.name} ({z.id})</option>)}
        </select>
        <button className="capture-button capture-block" type="button" disabled={!manualId} onClick={chooseManual}>
          Use this zone
        </button>
      </aside>
    </div>
  );
}

function QrIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" strokeLinejoin="round" />
    </svg>
  );
}
