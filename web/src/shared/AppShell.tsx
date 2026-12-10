// Shared (add-only): the app frame. Desktop: left rail with the user's screens grouped by job.
// Phone: compact top bar and a scrolling row of the same links. Plus route guards (C6 roles).
import { t, useLanguage } from "./i18n";
import { type ReactNode, useState } from "react";
import { auth } from "./firebase";
import { Navigate, NavLink } from "react-router-dom";
import type { Role } from "./types";
import { hasRole, useRole } from "./useRole";
import "./appShell.css";

export const APP_NAME = "SiteSync";

/** Who may open each screen group (admin may open everything). */
export const ACCESS: Record<"capture" | "review" | "dashboard" | "setup", Role[]> = {
  capture: ["supervisor"],
  review: ["supervisor", "engineer"],
  dashboard: ["engineer", "owner", "supervisor"],
  setup: ["engineer"],
};

type Icon = "walk" | "check" | "list" | "tasks" | "chart" | "building" | "book" | "summary" | "alert" | "box" | "pay" | "bell" | "cog" | "pulse";
interface Item { to: string; label: string; roles: Role[]; icon: Icon }
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "On site", items: [
    { to: "/capture", label: "Record walk", roles: ["supervisor"], icon: "walk" },
    { to: "/review", label: "Review", roles: ["supervisor", "engineer"], icon: "check" },
    { to: "/dashboard/walks", label: "My walks", roles: ["supervisor"], icon: "list" },
    { to: "/dashboard/tasks", label: "Tasks", roles: ["supervisor"], icon: "tasks" },
  ] },
  { title: "Progress", items: [
    { to: "/dashboard/insights", label: "Insights", roles: ["engineer", "owner"], icon: "chart" },
    { to: "/dashboard/site", label: "Site progress", roles: ["engineer", "supervisor"], icon: "building" },
    { to: "/dashboard/diary", label: "Site diary", roles: ["engineer"], icon: "book" },
    { to: "/dashboard/progress", label: "Owner summary", roles: ["engineer", "owner"], icon: "summary" },
  ] },
  { title: "Records", items: [
    { to: "/dashboard/defects", label: "Defects", roles: ["engineer", "owner", "supervisor"], icon: "alert" },
    { to: "/dashboard/materials", label: "Materials & equipment", roles: ["engineer", "owner", "supervisor"], icon: "box" },
    { to: "/dashboard/pay", label: "Pay & WhatsApp", roles: ["engineer"], icon: "pay" },
    { to: "/dashboard/alerts", label: "Alerts", roles: ["engineer", "owner"], icon: "bell" },
  ] },
  { title: "Project", items: [
    { to: "/admin", label: "Project setup", roles: ["engineer"], icon: "cog" },
    { to: "/dashboard/status", label: "System status", roles: ["engineer"], icon: "pulse" },
  ] },
];

/** Outline icons (24px grid, 1.75 stroke), always shown with a text label. */
const PATHS: Record<Icon, string> = {
  walk: "M13 4a1.5 1.5 0 1 0 0-.01M10 21l2-6 3 3v3M8 12l3-4 3 1 2 3M11 8l-1 7",
  check: "M4 12l5 5L20 6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  tasks: "M9 11l2 2 4-4M5 4h14v16H5z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  building: "M4 21V7l8-4 8 4v14M4 13h16M4 17h16M9 21v-4h6v4",
  book: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM5 16a4 4 0 0 1 4-4h10",
  summary: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3",
  alert: "M12 3l10 18H2zM12 10v4M12 17h.01",
  box: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
  pay: "M3 6h18v12H3zM3 10h18M7 15h3",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  pulse: "M3 12h4l3-7 4 14 3-7h4",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.3-1.3.3-2-3-1-1 2h-2L9 3 6 4l.3 2L5 7.3 3 7 2 10l2 1v2l-2 1 1 3 2-.3L6.3 18 6 20l3 1 1-2h2l1 2 3-1-.3-2 1.3-1.3 2 .3 1-3-2-1z",
};
function NavIcon({ name }: { name: Icon }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function AppHeader() {
  const { role, projectName } = useRole();
  const [lang, setLang] = useLanguage();
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => hasRole(role, i.roles)) })).filter((g) => g.items.length);
  return (
    <aside className="app-rail" aria-label={t("App")}>
      <div className="app-rail-top">
        <NavLink to="/" className="app-brand" aria-label={`${APP_NAME} home`}>
          <span className="app-brand-mark" aria-hidden="true" />
          <span>{APP_NAME}</span>
        </NavLink>
        {projectName && <p className="app-project" title={projectName}>{projectName}</p>}
      </div>
      {groups.length > 0 && (
        <nav aria-label={t("Main")} className="app-nav">
          {groups.map((g) => (
            <div key={g.title} className="app-nav-group">
              <p className="app-nav-title">{t(g.title)}</p>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => `app-nav-link${isActive ? " is-active" : ""}`}>
                  <NavIcon name={n.icon} /><span>{t(n.label)}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      )}
      <label className="app-lang">
        <span>{t("Language")}</span>
        <select value={lang ?? "en"} onChange={(e) => setLang(e.target.value as "en" | "si")} aria-label={t("Language")}>
          <option value="en">English</option>
          <option value="si">සිංහල</option>
        </select>
      </label>
      {role && <p className="app-role"><span className="app-role-dot" aria-hidden="true" />{t("Signed in as")} {t(role[0].toUpperCase() + role.slice(1))}</p>}
    </aside>
  );
}

/** Quiet placeholder while the role loads (no text flash, no layout jump). */
function ShellLoading() {
  return (
    <div className="app-loading" role="status">
      <span className="sr-only">{t("Opening your workspace…")}</span>
      <span className="app-sk" style={{ width: "34%", height: 22 }} />
      <span className="app-sk" style={{ width: "58%", height: 12 }} />
      <span className="app-sk" style={{ width: "100%", height: 120, marginTop: 10 }} />
    </div>
  );
}

function Blocked({ title, message }: { title: string; message: string }) {
  return (
    <section className="app-blocked" role="alert">
      <h1>{title}</h1>
      <p>{message}</p>
      <NavLink to="/" className="app-blocked-link">{t("Go to my home screen")}</NavLink>
    </section>
  );
}

/**
 * A signed-in account with no role on this project yet (for example right after sign up).
 * The role listener is live, so this screen opens the right home as soon as an admin adds them.
 */
function WaitingForAccess({ error }: { error: string | null }) {
  const user = auth.currentUser;
  const [copied, setCopied] = useState(false);
  const notMember = !error || /not a member/i.test(error);
  async function copyId() {
    if (!user) return;
    try { await navigator.clipboard.writeText(user.uid); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  }
  return (
    <section className="app-waiting" aria-labelledby="waiting-title">
      <span className="app-waiting-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        </svg>
      </span>
      <h1 id="waiting-title">{t("Waiting for access")}</h1>
      <p>{notMember
        ? t("Your account is ready. Ask your project admin to add you to the project and choose your role. This page opens your screens as soon as they do.")
        : error}</p>
      {user && (
        <div className="app-waiting-id">
          <span className="min-w-0">
            <span className="app-waiting-label">{user.email ?? t("Your account")}</span>
            <code title={user.uid}>{user.uid}</code>
          </span>
          <button type="button" onClick={() => void copyId()}>{copied ? t("Copied") : t("Copy user ID")}</button>
        </div>
      )}
      <ol className="app-waiting-steps">
        <li>{t("Send your user ID to your project admin.")}</li>
        <li>{t("They add you on the Team page as a supervisor, engineer or owner.")}</li>
        <li>{t("Keep this page open. It updates by itself.")}</li>
      </ol>
      <p className="app-waiting-live" role="status"><span aria-hidden="true" />{t("Checking for access")}</p>
    </section>
  );
}

/** Renders children only for the allowed roles; others get a clear message. */
export function RequireRole({ allow, children }: { allow: Role[]; children: ReactNode }) {
  const { loading, role, error } = useRole();
  if (loading) return <ShellLoading />;
  if (!role) return <WaitingForAccess error={error} />;
  if (!hasRole(role, allow)) {
    return <Blocked title={t("Not available for your role")} message={`This screen is for ${[...allow, "admin"].join(", ").replace(/, ([^,]*)$/, " and $1")} accounts. You are signed in as ${role}.`} />;
  }
  return <>{children}</>;
}

/** "/" sends each role to the screen they use most. */
export function RoleHome() {
  const { loading, role, error } = useRole();
  if (loading) return <ShellLoading />;
  if (!role) return <WaitingForAccess error={error} />;
  const home = role === "supervisor" ? "/capture" : role === "owner" ? "/dashboard/insights" : "/dashboard/diary";
  return <Navigate to={home} replace />;
}
