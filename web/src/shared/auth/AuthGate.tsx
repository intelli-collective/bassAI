import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { auth } from "../firebase";
import { AuthLayout } from "./AuthLayout";
import { AuthScreen, authPaths } from "./AuthScreens";

const publicPaths = new Set<string>(Object.values(authPaths));

function SessionControls({ user }: { user: User }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const signingOut = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirmSignOut() {
    if (signingOut.current) return;
    signingOut.current = true;
    setPending(true);
    setError("");
    try {
      await signOut(auth);
    } catch {
      setError("Could not sign out. Try again.");
    } finally {
      signingOut.current = false;
      setPending(false);
    }
  }

  return (
    <div className="auth-session">
      <span>{user.email}</span>
      <button type="button" onClick={() => { setError(""); dialog.current?.showModal(); }}>Sign out</button>
      <dialog ref={dialog} className="auth-confirm" aria-labelledby="sign-out-title"
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <h2 id="sign-out-title">Sign out?</h2>
        <p>You’ll need to sign in again to access your projects.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="auth-confirm-actions">
          <button className="auth-button" type="button" autoFocus disabled={pending}
            onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="auth-button auth-primary" type="button" disabled={pending}
            onClick={() => void confirmSignOut()}>{pending ? "Signing out…" : "Sign out"}</button>
        </div>
      </dialog>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const location = useLocation();
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  if (user === undefined) {
    return <AuthLayout title="Opening SiteSync"><p role="status">Checking your session…</p></AuthLayout>;
  }

  const isPublicPath = publicPaths.has(location.pathname);
  const savedPath: unknown = location.state?.returnTo;
  const returnTo = typeof savedPath === "string" && /^\/(?![\\/])/.test(savedPath) ? savedPath : undefined;
  const recoveryAction = location.pathname === authPaths.reset || location.pathname === authPaths.updated;

  if (!user || recoveryAction) {
    const entry = isPublicPath ? returnTo : location.pathname + location.search + location.hash;
    return <AuthScreen returnTo={entry} />;
  }
  if (isPublicPath) return <Navigate to={returnTo ?? "/"} replace />;

  return <><SessionControls user={user} />{children}</>;
}
