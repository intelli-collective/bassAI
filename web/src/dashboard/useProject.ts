// S4 (M4): signed-in user's role on the active project (C6). Read-only.
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "../shared/firebase";
import type { Role } from "../shared/types";
import type { ProjectDoc } from "./types";

export interface ProjectState { loading: boolean; role: Role | null; project: ProjectDoc | null; error: string | null }

export function useProject(): ProjectState {
  const [state, setState] = useState<ProjectState>({ loading: true, role: null, project: null, error: null });

  useEffect(() => {
    let stopDoc: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopDoc?.();
      if (!user) {
        setState({ loading: false, role: null, project: null, error: "Please sign in." });
        return;
      }
      stopDoc = onSnapshot(
        doc(db, "projects", PROJECT_ID),
        (snap) => {
          const project = (snap.data() as ProjectDoc | undefined) ?? null;
          const members = project?.members ?? {};
          // Seed without a UID map stores members by email, so check both.
          const role = members[user.uid] ?? (user.email ? members[user.email] : undefined) ?? null;
          setState({ loading: false, role, project, error: role ? null : "You are not a member of this project." });
        },
        (e) => setState({
          loading: false, role: null, project: null,
          error: e.code === "permission-denied" ? "You are not a member of this project." : e.message,
        }),
      );
    });
    return () => { stopAuth(); stopDoc?.(); };
  }, []);

  return state;
}

/** admin can do everything an engineer can (C6). */
export function can(role: Role | null, ...allowed: Role[]): boolean {
  return role === "admin" || (role !== null && allowed.includes(role));
}
