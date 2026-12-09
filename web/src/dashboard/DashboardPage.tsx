// S4 (M4): dashboard shell. Nested routes under /dashboard/* (App.tsx belongs to M2 and is not edited).
import { t } from "../shared/i18n";
import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import type { Role } from "../shared/types";
import { can, useProject } from "./useProject";
import { PageState } from "./ui";
import DiaryPage from "./DiaryPage";
import ReportView from "./ReportView";
import DefectsPage from "./DefectsPage";
import DefectDetail from "./DefectDetail";
import PayPage from "./PayPage";
import ProgressPage from "./ProgressPage";
import AlertsPage from "./AlertsPage";
import InsightsPage from "./InsightsPage";
import StatusPage from "./StatusPage";
import TasksPage from "./TasksPage";
import WalksPage from "./WalksPage";
import MaterialsPage from "./MaterialsPage";
import PaySlips from "./PaySlips";
import SiteBoard from "./SiteBoard";
import { LanguageFirstRun } from "./LanguageChooser";
import { useOutputLanguage } from "./prefs";
import "./dashboard.css";


function homeFor(role: Role): string {
  if (role === "owner") return "insights";
  if (role === "supervisor") return "walks";
  return "diary";
}

/** Shows children only to the given roles (the API and Firestore rules enforce the same). */
function Only({ role, roles, children }: { role: Role; roles: Role[]; children: JSX.Element }) {
  return can(role, ...roles) ? children : <PageState kind="error" message={t("Your role can't open this page.")} />;
}

export default function DashboardPage() {
  const { pathname } = useLocation();
  const { loading, role, project, error } = useProject();
  const [lang] = useOutputLanguage();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); }, [pathname]);

  // App.tsx also renders this page at "/". Keep every dashboard URL under /dashboard.
  if (!pathname.startsWith("/dashboard")) return <Navigate to="/dashboard" replace />;
  if (loading) return <PageState kind="loading" message={t("Loading your project…")} />;
  if (error || !role) return <PageState kind="error" message={error ?? "No role on this project."} />;

  const home = `/dashboard/${homeFor(role)}`;

  return (
    <div className="baas-s4 mx-auto max-w-6xl">
      {/* Navigation lives in the app rail (shared/AppShell). This row only holds page-level settings. */}
      {can(role, "engineer", "owner") && (
        <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#596961]">{project?.location ?? ""}</p>
        </div>
      )}

      {can(role, "engineer", "owner") && <LanguageFirstRun />}
      <div key={`${pathname}-${lang}`} className="baas-page" lang={lang === "si" ? "si" : "en"}>
      <Routes>
        <Route index element={<Navigate to={home} replace />} />
        <Route path="diary" element={<Only role={role} roles={["engineer"]}><DiaryPage /></Only>} />
        <Route path="reports/:reportId" element={<Only role={role} roles={["engineer", "owner"]}><ReportView /></Only>} />
        <Route path="progress" element={<Only role={role} roles={["engineer", "owner"]}><ProgressPage role={role} /></Only>} />
        <Route path="defects" element={<DefectsPage />} />
        <Route path="defects/:defectId" element={<DefectDetail role={role} />} />
        <Route path="walks" element={<Only role={role} roles={["supervisor"]}><WalksPage /></Only>} />
        <Route path="tasks" element={<Only role={role} roles={["supervisor"]}><TasksPage /></Only>} />
        <Route path="insights" element={<Only role={role} roles={["engineer", "owner"]}><InsightsPage role={role} /></Only>} />
        <Route path="status" element={<Only role={role} roles={["engineer"]}><StatusPage /></Only>} />
        <Route path="site" element={<Only role={role} roles={["engineer", "supervisor"]}><SiteBoard role={role} /></Only>} />
        <Route path="pay/slips" element={<Only role={role} roles={["engineer"]}><PaySlips /></Only>} />
        <Route path="materials" element={<MaterialsPage role={role} />} />
        <Route path="pay" element={<Only role={role} roles={["engineer"]}><PayPage /></Only>} />
        <Route path="alerts" element={<Only role={role} roles={["engineer", "owner"]}><AlertsPage role={role} /></Only>} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
      </div>
    </div>
  );
}
