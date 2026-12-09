// S4 (M4): date helpers in the user's local time (Sri Lanka), YYYY-MM-DD like the contracts.
import type { Timestamp } from "firebase/firestore";

export function isoLocal(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export const today = (): string => isoLocal(new Date());

/** Monday of the week that contains `iso` (pay weeks start on Monday). */
export function mondayOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoLocal(d);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((new Date(`${toIso}T00:00:00`).getTime() - new Date(`${fromIso}T00:00:00`).getTime()) / 86400000);
}

export function when(ts?: Timestamp): string {
  return ts ? ts.toDate().toLocaleString("en-LK", { dateStyle: "medium", timeStyle: "short" }) : "";
}

export const lkr = (n: number): string => `Rs. ${n.toLocaleString("en-LK")}`;
