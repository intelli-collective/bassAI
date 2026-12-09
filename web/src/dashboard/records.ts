// S4 (M4): read CONFIRMED review items across recent captures (read-only; engineer and supervisor roles).
import { collection, getDocs, query, where } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "../shared/firebase";
import type { CaptureDoc, ItemDoc, ItemType } from "../shared/types";
import { isoLocal } from "./dates";

export interface ConfirmedItem {
  captureId: string; date: string; zoneId: string; type: ItemType;
  data: Record<string, unknown>; source: ItemDoc["source"]; framePath: string | null;
}

/** Confirmed captures the signed-in user may read. Supervisors may read only their own (C6 rules), so the
 * query must ask for exactly that or Firestore rejects it. */
export function confirmedCapturesQuery(onlyMine: boolean) {
  const base = collection(db, "projects", PROJECT_ID, "captures");
  return onlyMine
    ? query(base, where("status", "==", "confirmed"), where("supervisorUid", "==", auth.currentUser?.uid ?? ""))
    : query(base, where("status", "==", "confirmed"));
}

/** Items a supervisor confirmed or edited (edits win), from confirmed captures in the last `days` days.
 * `onlyMine` = true for supervisors (their own walks only). */
export async function loadConfirmedItems(types: ItemType[], days: number, onlyMine = false): Promise<ConfirmedItem[]> {
  const from = new Date();
  from.setDate(from.getDate() - days);
  const fromIso = isoLocal(from);
  const caps = await getDocs(confirmedCapturesQuery(onlyMine));
  const recent = caps.docs.filter((c) => (c.data() as CaptureDoc).date >= fromIso);
  const out: ConfirmedItem[] = [];
  await Promise.all(recent.map(async (c) => {
    const cap = c.data() as CaptureDoc;
    const items = await getDocs(query(collection(c.ref, "items"), where("type", "in", types)));
    for (const it of items.docs) {
      const item = it.data() as ItemDoc;
      if (item.reviewState !== "confirmed" && item.reviewState !== "edited") continue;
      out.push({
        captureId: c.id, date: cap.date, zoneId: cap.zoneId, type: item.type, source: item.source,
        framePath: item.framePath, data: { ...item.data, ...(item.editedData ?? {}) },
      });
    }
  }));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
