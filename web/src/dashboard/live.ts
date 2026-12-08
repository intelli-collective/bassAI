// S4 (M4): small live-read hooks over Firestore (screens read directly, write only through routes).
import { useEffect, useState } from "react";
import { onSnapshot, type DocumentReference, type Query } from "firebase/firestore";
import type { WithId } from "./types";

export interface Live<T> { data: T; loading: boolean; error: string | null }

function message(e: { code?: string; message: string }): string {
  return e.code === "permission-denied" ? "You don't have access to this data." : e.message;
}

/** Live list. Pass null to skip (e.g. when the role may not read it). */
export function useLiveQuery<T>(make: () => Query | null, deps: unknown[]): Live<WithId<T>[]> {
  const [state, setState] = useState<Live<WithId<T>[]>>({ data: [], loading: true, error: null });
  useEffect(() => {
    const q = make();
    if (!q) { setState({ data: [], loading: false, error: null }); return; }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => ({ ...(d.data() as T), id: d.id })), loading: false, error: null }),
      (e) => setState({ data: [], loading: false, error: message(e) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Live single document. */
export function useLiveDoc<T>(make: () => DocumentReference | null, deps: unknown[]): Live<WithId<T> | null> {
  const [state, setState] = useState<Live<WithId<T> | null>>({ data: null, loading: true, error: null });
  useEffect(() => {
    const ref = make();
    if (!ref) { setState({ data: null, loading: false, error: null }); return; }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      ref,
      (snap) => setState({ data: snap.exists() ? { ...(snap.data() as T), id: snap.id } : null, loading: false, error: null }),
      (e) => setState({ data: null, loading: false, error: message(e) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
