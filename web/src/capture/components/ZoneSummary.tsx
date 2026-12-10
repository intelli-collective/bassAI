// S2 (M2): the confirmed zone, shown beside the recorder, with a way back to step 1.
import type { Zone } from "../lib/zoneQr";

interface Props { zone: Zone; onChange?: () => void }

export function ZoneSummary({ zone, onChange }: Props) {
  return (
    <div className="capture-zone">
      <p className="capture-zone-label">Site zone</p>
      <p className="capture-zone-name">{zone.name}</p>
      <p className="capture-zone-id">{zone.id}</p>
      {onChange && <button className="capture-link" type="button" onClick={onChange}>Change zone</button>}
    </div>
  );
}
