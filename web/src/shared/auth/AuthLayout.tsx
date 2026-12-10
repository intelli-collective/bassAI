import type { ReactNode } from "react";
import cover from "./construction-cover.webp";
import joinCover from "./construction-join.webp";
import "./auth.css";

export type AuthSide = "sign-in" | "sign-up";

const photos: Record<AuthSide, { src: string; caption: string }> = {
  "sign-in": { src: cover, caption: "Walk the site, talk, and the day's records are ready." },
  "sign-up": { src: joinCover, caption: "Bring your supervisors, engineers and owners onto one site record." },
};

/**
 * Persistent frame for the auth screens. It stays mounted while the route changes,
 * so switching between sign in and sign up slides the photo to the other side
 * instead of re-rendering the page.
 */
export function AuthFrame({ side = "sign-in", children }: { side?: AuthSide; children?: ReactNode }) {
  return (
    <main className="auth-layout" data-side={side}>
      <div className="auth-panel">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 21h16M6 21V4h12v17M10 8h4m-4 4h4m-4 9v-5h4v5" />
            </svg>
          </span>
          SiteSync
        </div>
        {children}
      </div>
      <div className="auth-cover" aria-hidden="true">
        {(Object.keys(photos) as AuthSide[]).map((key) => (
          <figure key={key} className="auth-photo" data-active={key === side}>
            <img src={photos[key].src} alt="" width="640" height="640" loading={key === "sign-in" ? "eager" : "lazy"} />
            <figcaption>{photos[key].caption}</figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}

/** Title, description and form for one auth screen. Keyed by the screen so it fades in on change. */
export function AuthContent({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <section className="auth-content" aria-labelledby="auth-title">
      <h1 id="auth-title">{title}</h1>
      {description && <p className="auth-description">{description}</p>}
      {children}
    </section>
  );
}

/** Stand-alone screen (used while the session loads). */
export function AuthLayout({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <AuthFrame>
      <AuthContent title={title} description={description}>{children}</AuthContent>
    </AuthFrame>
  );
}
