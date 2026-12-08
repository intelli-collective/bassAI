// Shared (add-only): the signed-in user's role on the active project (C6), live.
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "./firebase";
import type { Role } from "./types";

export interface RoleState { loading: boolean; role: Role | null; error: string | null; projectName?: string; email?: string }

export function useRole(): RoleState {
  const [state, setState] = useState<RoleState>({ loading: true, role: null, error: null });
  useEffect(() => {
    let stopDoc: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopDoc?.();
      if (!user) { setState({ loading: false, role: null, error: null }); return; }
      stopDoc = onSnapshot(
        doc(db, "projects", PROJECT_ID),
        (snap) => {
          const members = (snap.data()?.members ?? {}) as Record<string, Role>;
          const role = members[user.uid] ?? (user.email ? members[user.email] : undefined) ?? null;
          setState({ loading: false, role, projectName: snap.data()?.name as string | undefined, email: user.email ?? undefined,
            error: role ? null : "You are not a member of this project yet. Ask the project admin to add you." });
        },
        (e) => setState({ loading: false, role: null,
          error: e.code === "permission-denied" ? "You are not a member of this project yet. Ask the project admin to add you." : e.message }),
      );
    });
    return () => { stopAuth(); stopDoc?.(); };
  }, []);
  return state;
}

/** admin can do everything (C6). */
export const hasRole = (role: Role | null, allowed: Role[]) => role === "admin" || (role !== null && allowed.includes(role));
