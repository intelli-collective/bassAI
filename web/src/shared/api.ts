// Shared (M2, add-only). C5 client: every call sends the Firebase ID token.
import { auth } from "./firebase";

export type ApiResult<T> = { ok: boolean; data: T | null; error: { code: string; message: string } | null };

export async function api<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<ApiResult<T>> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}
