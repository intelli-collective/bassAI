// S4 (M4): C5 calls used by the dashboard. Wraps shared api() so screens get one simple result shape.
import { api } from "../shared/api";
import { PROJECT_ID } from "../shared/firebase";

export type Result<T> = { ok: true; data: T } | { ok: false; message: string };

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T>> {
  try {
    const r = await api<T>(method, path, body);
    if (r?.ok && r.data !== null && r.data !== undefined) return { ok: true, data: r.data };
    // FastAPI HTTPException replies with { detail } instead of the C5 envelope.
    const detail = (r as unknown as { detail?: string })?.detail;
    return { ok: false, message: r?.error?.message ?? detail ?? "The request failed." };
  } catch {
    return { ok: false, message: "Can't reach the API. Check that it is running and VITE_API_URL is set." };
  }
}

const P = `/projects/${PROJECT_ID}`;

/** S4: merge the day's confirmed captures and write the report. */
export const generateReport = (date: string, audience: "engineer" | "owner", language: "en" | "si") =>
  call<{ reportId: string; pdfPath: string | null }>("POST", `${P}/reports`, { date, audience, language });

/** S4: the engineer signs off a report (C6 "approve the diary"). */
export const approveReport = (reportId: string) =>
  call<{ reportId: string; approvedBy: string; approvedAt: string }>("POST", `${P}/reports/${encodeURIComponent(reportId)}/approve`);

/** S3 route (M3): weekly pay sheet computed by code. */
export const generatePaySheet = (week: string) =>
  call<{ weekId: string; total: number }>("POST", `${P}/paysheet?week=${encodeURIComponent(week)}`);

/** S4: WhatsApp text and wa.me link for one worker. */
export const getWorkerMessage = (workerId: string, week: string, lang: "en" | "si") =>
  call<{ text: string; link: string }>("GET", `${P}/workers/${workerId}/message?week=${encodeURIComponent(week)}&lang=${lang}`);

/** S2 route (M2): idle rented equipment rule. */
export const runIdleCheck = (date: string) =>
  call<{ alerts: { equipmentId: string; idleDays: number; costLkr: number; message: string }[] }>(
    "POST", `${P}/alerts/run`, { date });
