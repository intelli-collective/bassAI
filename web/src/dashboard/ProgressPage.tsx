// S4 (M4): owner view. Latest owner summary, defect counts and alerts. No worker pay, no capture evidence (C6).
import { t } from "../shared/i18n";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { collection, query, where } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc, Role } from "../shared/types";
import { AlertsList } from "./AlertsPage";
import { when } from "./dates";
import { useLiveQuery } from "./live";
import type { ReportDoc } from "./types";
import { can } from "./useProject";
import { Card, PageHeader, PageState } from "./ui";

export default function ProgressPage({ role }: { role: Role }) {
  const reports = useLiveQuery<ReportDoc>(
    () => query(collection(db, "projects", PROJECT_ID, "reports"), where("audience", "==", "owner")), []);
  const defects = useLiveQuery<DefectDoc>(() => collection(db, "projects", PROJECT_ID, "defects"), []);

  // Sorted here instead of orderBy, so no composite Firestore index is needed.
  const sorted = [...reports.data].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  const latest = sorted[0];
  const open = defects.data.filter((d) => d.status === "open").length;
  const fixed = defects.data.filter((d) => d.status === "fixed").length;

  return (
    <section>
      <PageHeader title={t("Owner summary")} subtitle={t("Written only from records the site team confirmed.")} />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        <Card><p className="text-xs text-[#596961]">{t("Open defects")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{defects.loading ? "…" : open}</p></Card>
        <Card><p className="text-xs text-[#596961]">{t("Fixed defects")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{defects.loading ? "…" : fixed}</p></Card>
        <Card><p className="text-xs text-[#596961]">{t("Latest summary")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{latest?.date ?? "—"}</p></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div>
          <h2 className="mb-2 text-sm font-semibold text-[#596961]">{t("Latest owner summary")}</h2>
          {reports.loading ? <PageState kind="loading" /> : reports.error ? <PageState kind="error" message={reports.error} /> :
            !latest ? <PageState kind="empty" message={can(role, "engineer")
              ? "No owner summary yet. Generate one from the Site diary (For: Owner)."
              : "No summary yet. Your engineer will publish one after the day's videos are confirmed."} /> : (
              <Card>
                <article className="baas-report" lang={latest.language}><ReactMarkdown>{latest.markdown}</ReactMarkdown></article>
                <div className="no-print mt-4 flex justify-end">
                  <Link to={`/dashboard/reports/${latest.id}`} className="text-sm text-[#215A4B] hover:underline">{t("Open to print or save as PDF")}</Link>
                </div>
              </Card>
            )}
          {sorted.length > 1 && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-semibold text-[#596961]">{t("Earlier summaries")}</h3>
              <ul className="grid gap-2">
                {sorted.slice(1, 8).map((r) => (
                  <li key={r.id}>
                    <Link to={`/dashboard/reports/${r.id}`} className="flex justify-between rounded-lg border border-[#DCE5DF] bg-white px-3 py-2 text-sm hover:border-[#215A4B]">
                      <span>{r.date}</span><span className="text-xs text-[#596961]">{when(r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <h2 className="mb-2 text-sm font-semibold text-[#596961]">{t("Alerts")}</h2>
          <AlertsList limit={5} />
        </div>
      </div>
    </section>
  );
}
