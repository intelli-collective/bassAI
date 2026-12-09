import type { ReactNode } from "react";
import cover from "./construction-cover.webp";
import "./auth.css";

export function AuthLayout({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <main className="auth-layout">
      <div className="auth-panel">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 21h16M6 21V4h12v17M10 8h4m-4 4h4m-4 9v-5h4v5" />
            </svg>
          </span>
          SiteSync
        </div>
        <section className="auth-content" aria-labelledby="auth-title">
          <h1 id="auth-title">{title}</h1>
          {description && <p className="auth-description">{description}</p>}
          {children}
        </section>
      </div>
      <picture className="auth-cover">
        <source media="(min-width: 768px)" srcSet={cover} />
        <img alt="" width="640" height="844" />
      </picture>
    </main>
  );
}
