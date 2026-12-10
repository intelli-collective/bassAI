// S2 (M2): zone QR codes. Admin prints `baas:{pid}:{zoneId}` (C3 zones.qrValue);
// the supervisor scans one before recording. Pure functions, no Firebase.

export interface Zone { id: string; name: string; qrValue?: string }

export type ZoneQrProblem = "format" | "project" | "zone";
export type ZoneQrResult = { ok: true; zone: Zone } | { ok: false; problem: ZoneQrProblem };

const ZONE_QR = /^baas:([^:\s/]+):([^:\s/]+)$/;

/** `baas:{pid}:{zoneId}` -> its parts, or null for any other text. */
export function parseZoneQr(raw: string): { projectId: string; zoneId: string } | null {
  const match = ZONE_QR.exec(raw.trim());
  return match ? { projectId: match[1], zoneId: match[2] } : null;
}

/** Checks a scanned code against the active project and its zones. */
export function resolveZoneQr(raw: string, projectId: string, zones: Zone[]): ZoneQrResult {
  const code = parseZoneQr(raw);
  if (!code) return { ok: false, problem: "format" };
  if (code.projectId !== projectId) return { ok: false, problem: "project" };
  const zone = zones.find((z) => z.id === code.zoneId);
  return zone ? { ok: true, zone } : { ok: false, problem: "zone" };
}

export const ZONE_QR_MESSAGES: Record<ZoneQrProblem, string> = {
  format: "This is not a site zone code. Scan the QR code posted in the zone.",
  project: "This zone code belongs to another project. Scan a code from this site.",
  zone: "This zone is not set up on the project. Ask the project admin, or choose the zone from the list.",
};
