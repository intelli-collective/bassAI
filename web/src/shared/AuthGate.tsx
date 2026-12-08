// Shared (M2, add-only). Email/password sign-in for the demo accounts in contracts/seed.
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { useEffect, useState, type ReactNode } from "react";
import { auth } from "./firebase";

export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <p className="p-4">Loading…</p>;
  if (!user)
    return (
      <form
        className="mx-auto mt-16 flex max-w-xs flex-col gap-2"
        onSubmit={(e) => { e.preventDefault(); signInWithEmailAndPassword(auth, email, password); }}
      >
        <h1 className="text-xl font-semibold">SiteSync</h1>
        <input className="rounded border p-2" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="rounded border p-2" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="rounded bg-gray-800 p-2 text-white">Sign in</button>
      </form>
    );
  return (
    <>
      <div className="flex justify-end p-2 text-xs">
        {user.email} · <button className="ml-1 underline" onClick={() => signOut(auth)}>Sign out</button>
      </div>
      {children}
    </>
  );
}
