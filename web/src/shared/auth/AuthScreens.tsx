import { FirebaseError } from "firebase/app";
import {
  confirmPasswordReset, createUserWithEmailAndPassword, GoogleAuthProvider, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, updateProfile, verifyPasswordResetCode,
} from "firebase/auth";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { auth } from "../firebase";
import { AuthContent, AuthFrame } from "./AuthLayout";

export const authPaths = {
  signIn: "/sign-in",
  signUp: "/sign-up",
  forgot: "/forgot-password",
  checkEmail: "/check-email",
  reset: "/reset-password",
  updated: "/password-updated",
};

const googleEnabled = import.meta.env.VITE_ENABLE_GOOGLE_AUTH === "true";

function errorMessage(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
      case "auth/user-disabled":
        return "Email or password is incorrect.";
      case "auth/weak-password":
      case "auth/password-does-not-meet-requirements":
        return "Choose a stronger password: at least 8 characters, with letters and numbers.";
      case "auth/expired-action-code":
      case "auth/invalid-action-code":
        return "This reset link is invalid or has expired. Request a new link to continue.";
      case "auth/network-request-failed":
        return "Could not connect. Check your connection and try again.";
      case "auth/too-many-requests":
        return "Too many attempts. Wait a moment and try again.";
      case "auth/email-already-in-use":
        return "An account already uses this email. Sign in instead, or reset your password.";
      case "auth/invalid-email":
        return "Enter a valid email address.";
      case "auth/operation-not-allowed":
        return "Email sign-up is turned off for this project. Ask your project admin to create your account.";
      case "auth/popup-closed-by-user":
        return "Google sign-in was closed. Try again when you're ready.";
    }
  }
  return "Something went wrong. Please try again.";
}

function useSubmission() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { submit, pending, error, setError };
}

function ErrorMessage({ message }: { message: string }) {
  return message ? <p role="alert" className="auth-error">{message}</p> : null;
}

function BackToSignIn({ returnTo, primary = false }: { returnTo?: string; primary?: boolean }) {
  return (
    <Link className={primary ? "auth-button auth-primary" : "auth-button"} to={authPaths.signIn} state={{ returnTo }}>
      Back to sign in
    </Link>
  );
}

function AuthTabs({ active, returnTo }: { active: "sign-in" | "sign-up"; returnTo?: string }) {
  return (
    <nav className="auth-tabs" data-active={active} aria-label="Account">
      <span className="auth-tabs-thumb" aria-hidden="true" />
      <Link to={authPaths.signIn} state={{ returnTo }} replace aria-current={active === "sign-in" ? "page" : undefined}>
        Sign in
      </Link>
      <Link to={authPaths.signUp} state={{ returnTo }} replace aria-current={active === "sign-up" ? "page" : undefined}>
        Create account
      </Link>
    </nav>
  );
}

function SignUp({ returnTo }: { returnTo?: string }) {
  const { submit, pending, error, setError } = useSubmission();

  function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const password = String(form.get("password"));
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (password !== form.get("confirmPassword")) { setError("Passwords do not match."); return; }
    void submit(async () => {
      const created = await createUserWithEmailAndPassword(auth, String(form.get("email")).trim(), password);
      if (name) await updateProfile(created.user, { displayName: name }).catch(() => undefined);
    });
  }

  return (
    <AuthContent title="Create your account"
      description="Your project admin gives you a role after you sign up. Workers don't need an account.">
      <AuthTabs active="sign-up" returnTo={returnTo} />
      <form className="auth-form" onSubmit={signUp}>
        <div className="auth-field">
          <label htmlFor="sign-up-name">Full name</label>
          <input id="sign-up-name" name="name" type="text" autoComplete="name" placeholder="Nimal Perera" required />
        </div>
        <div className="auth-field">
          <label htmlFor="sign-up-email">Work email</label>
          <input id="sign-up-email" name="email" type="email" autoComplete="email" placeholder="you@company.lk" required />
        </div>
        <div className="auth-field-pair">
          <div className="auth-field">
            <label htmlFor="sign-up-password">Password</label>
            <input id="sign-up-password" name="password" type="password" autoComplete="new-password"
              placeholder="8+ characters" minLength={8} required />
          </div>
          <div className="auth-field">
            <label htmlFor="sign-up-confirm">Confirm password</label>
            <input id="sign-up-confirm" name="confirmPassword" type="password" autoComplete="new-password"
              placeholder="Re-enter it" required />
          </div>
        </div>
        <ErrorMessage message={error} />
        <button className="auth-button auth-primary" type="submit" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthContent>
  );
}

export function SignIn({ returnTo }: { returnTo?: string }) {
  const { submit, pending, error } = useSubmission();

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(() => signInWithEmailAndPassword(auth, String(form.get("email")).trim(), String(form.get("password"))));
  }

  return (
    <AuthContent title="Welcome back" description="Sign in with your work email to open your site records.">
      <AuthTabs active="sign-in" returnTo={returnTo} />
      <form className="auth-form" onSubmit={signIn}>
        <div className="auth-field">
          <label htmlFor="sign-in-email">Email address</label>
          <input id="sign-in-email" name="email" type="email" autoComplete="username" placeholder="you@company.lk" required />
        </div>
        <div className="auth-field">
          <div className="auth-field-heading">
            <label htmlFor="sign-in-password">Password</label>
            <Link to={authPaths.forgot} state={{ returnTo }}>Forgot password?</Link>
          </div>
          <input id="sign-in-password" name="password" type="password" autoComplete="current-password"
            placeholder="Enter your password" required />
        </div>
        <ErrorMessage message={error} />
        <button className="auth-button auth-primary" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        {googleEnabled && (
          <>
            <div className="auth-divider">or</div>
            <button className="auth-button" type="button" disabled={pending}
              onClick={() => void submit(() => signInWithPopup(auth, new GoogleAuthProvider()))}>
              Continue with Google
            </button>
          </>
        )}
      </form>
    </AuthContent>
  );
}

function ForgotPassword({ returnTo }: { returnTo?: string }) {
  const navigate = useNavigate();
  const { submit, pending, error } = useSubmission();

  function sendReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    void submit(async () => {
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (cause) {
        if (!(cause instanceof FirebaseError && cause.code === "auth/user-not-found")) throw cause;
      }
      navigate(authPaths.checkEmail, { replace: true, state: { returnTo } });
    });
  }

  return (
    <AuthContent title="Forgot password" description="Enter the work email you use for SiteSync.">
      <form className="auth-form" onSubmit={sendReset}>
        <div className="auth-field">
          <label htmlFor="reset-email">Email address</label>
          <input id="reset-email" name="email" type="email" autoComplete="username" placeholder="you@company.lk" required />
        </div>
        <ErrorMessage message={error} />
        <button className="auth-button auth-primary" type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send reset link"}
        </button>
        <BackToSignIn returnTo={returnTo} />
      </form>
    </AuthContent>
  );
}

function ResetPassword({ code }: { code: string }) {
  const navigate = useNavigate();
  const [verification, setVerification] = useState<"checking" | "valid" | string>("checking");
  const { submit, pending, error, setError } = useSubmission();

  useEffect(() => {
    let active = true;
    setVerification("checking");
    verifyPasswordResetCode(auth, code).then(
      () => { if (active) setVerification("valid"); },
      (cause: unknown) => { if (active) setVerification(errorMessage(cause)); },
    );
    return () => { active = false; };
  }, [code]);

  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }
    void submit(async () => {
      await confirmPasswordReset(auth, code, password);
      navigate(authPaths.updated, { replace: true, state: { passwordUpdated: true } });
    });
  }

  if (verification === "checking") {
    return <AuthContent title="Checking your reset link"><p role="status">Validating the link…</p></AuthContent>;
  }
  if (verification !== "valid") return <InvalidReset description={verification} />;

  return (
    <AuthContent title="Set a new password" description="Choose a new password for your account.">
      <form className="auth-form" onSubmit={savePassword}>
        <div className="auth-field">
          <label htmlFor="new-password">New password</label>
          <input id="new-password" name="password" type="password" autoComplete="new-password"
            placeholder="Enter your new password" required />
        </div>
        <div className="auth-field">
          <label htmlFor="confirm-password">Confirm password</label>
          <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password"
            placeholder="Re-enter your new password" required />
        </div>
        <ErrorMessage message={error} />
        <button className="auth-button auth-primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save new password"}
        </button>
      </form>
    </AuthContent>
  );
}

function InvalidReset({ description = "This reset link is incomplete. Request a new link to continue." }: {
  description?: string;
}) {
  return (
    <AuthContent title="Reset link unavailable" description={description}>
      <div className="auth-form">
        <Link className="auth-button auth-primary" to={authPaths.forgot}>Request a new link</Link>
        <BackToSignIn />
      </div>
    </AuthContent>
  );
}

function Screen({ returnTo }: { returnTo?: string }) {
  const location = useLocation();
  switch (location.pathname) {
    case authPaths.signUp:
      return <SignUp returnTo={returnTo} />;
    case authPaths.forgot:
      return <ForgotPassword returnTo={returnTo} />;
    case authPaths.checkEmail:
      return (
        <AuthContent title="Check your email"
          description="If this email is linked to a SiteSync account, you’ll receive a link to reset your password.">
          <div className="auth-form"><BackToSignIn returnTo={returnTo} /></div>
        </AuthContent>
      );
    case authPaths.reset: {
      const parameters = new URLSearchParams(location.search);
      const code = parameters.get("oobCode");
      return code && parameters.get("mode") === "resetPassword" ? <ResetPassword key={code} code={code} /> : <InvalidReset />;
    }
    case authPaths.updated:
      if (location.state?.passwordUpdated !== true) return <Navigate to={authPaths.signIn} replace />;
      return (
        <AuthContent title="Password updated" description="Your new password is ready to use.">
          <div className="auth-form">
            <p className="auth-success" role="status"><span aria-hidden="true">✓</span> Password change saved</p>
            <BackToSignIn primary />
          </div>
        </AuthContent>
      );
    default:
      return <SignIn returnTo={returnTo} />;
  }
}

export function AuthScreen({ returnTo }: { returnTo?: string }) {
  const { pathname } = useLocation();
  return (
    <AuthFrame side={pathname === authPaths.signUp ? "sign-up" : "sign-in"}>
      <div className="auth-swap" key={pathname}>
        <Screen returnTo={returnTo} />
      </div>
    </AuthFrame>
  );
}
