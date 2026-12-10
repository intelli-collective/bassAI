// S2 (M2): the active project's zones (C3 `projects/{pid}/zones`), live.
import { collection, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db, PROJECT_ID } from "../../shared/firebase";
import type { Zone } from "../lib/zoneQr";

export interface ZonesState { zones: Zone[]; loading: boolean; error: string | null }

export function useProjectZones(): ZonesState {
  const [state, setState] = useState<ZonesState>({ zones: [], loading: true, error: null });

  useEffect(() => onSnapshot(
    collection(db, "projects", PROJECT_ID, "zones"),
    (snapshot) => {
      const zones = snapshot.docs
        .map((d) => ({ id: d.id, name: String(d.data().name ?? d.id), qrValue: d.data().qrValue as string | undefined }))
        .sort((a, b) => a.id.localeCompare(b.id));
      setState({ zones, loading: false, error: null });
    },
    () => setState({ zones: [], loading: false, error: "Could not load the site zones. Check your connection and reload." }),
  ), []);

  return state;
}
