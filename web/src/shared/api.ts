// Shared (M2, add-only). C5 client: every call sends the Firebase ID token.
// Always resolves to the C5 envelope: network failures, expired sessions and
// non-JSON replies (a proxy 502 or timeout page) become { ok: false, error }.
import { auth } from "./firebase";

export type ApiError = { code: string; message: string };
export type ApiResult<T> = { ok: boolean; data: T | null; error: ApiError | null };

const failure = <T>(code: string, message: string): ApiResult<T> => ({ ok: false, data: null, error: { code, message } });

const STATUS_MESSAGES: Record<number, string> = {
  401: "Your session has expired. Sign in again.",
  403: "Your account cannot do this on this project.",
  404: "The service could not find what you asked for.",
  502: "The service is busy or unavailable. Try again in a minute.",
  503: "The service is busy or unavailable. Try again in a minute.",
  504: "The service took too long to answer. Try again in a minute.",
};

function isEnvelope<T>(body: unknown): body is ApiResult<T> {
  return typeof body === "object" && body !== null && typeof (body as { ok?: unknown }).ok === "boolean";
}

export async function api<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<ApiResult<T>> {
  let token: string | undefined;
  try {
    token = await auth.currentUser?.getIdToken();
  } catch {
    return failure("unauthenticated", STATUS_MESSAGES[401]);
  }

  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return failure("network", "Can't reach the service. Check your connection and try again.");
  }

  const parsed: unknown = await res.json().catch(() => undefined);
  if (isEnvelope<T>(parsed)) return parsed;

  // FastAPI's { detail } shape (older routes) or a non-JSON page from a proxy.
  const detail = (parsed as { detail?: unknown } | undefined)?.detail;
  const message = typeof detail === "string" ? detail
    : res.ok ? "The service sent a reply this app cannot read. Try again."
      : STATUS_MESSAGES[res.status] ?? `The service replied with an error (${res.status}). Try again.`;
  return failure(res.ok ? "invalid_response" : `http_${res.status}`, message);
}
