// S4 (M4): one report, rendered from Markdown. "Print / Save as PDF" uses the browser (pdfPath stays null).
import { t } from "../shared/i18n";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { doc } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import { useRole } from "../shared/useRole";
import { approveReport } from "./dashboardApi";
import { when } from "./dates";
import { useLiveDoc } from "./live";
import type { ReportDoc } from "./types";
import { LANG_LABEL } from "./prefs";
import { can } from "./useProject";
import { Button, Card, Notice, PageState, Pill, Spinner } from "./ui";

export default function ReportView() {
  const { reportId = "" } = useParams();
  const report = useLiveDoc<ReportDoc>(() => doc(db, "projects", PROJECT_ID, "reports", reportId), [reportId]);
  const { role } = useRole();
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

  if (report.loading) return <PageState kind="loading" message={t("Loading report…")} />;
  if (report.error) return <PageState kind="error" message={report.error} />;
  if (!report.data) return <PageState kind="error" message={t("This report doesn't exist.")} />;
  const r = report.data;

  async function approve() {
    setApproving(true);
    setApproveError(null);
    const res = await approveReport(reportId);   // the live doc picks up approvedAt
    setApproving(false);
    if (!res.ok) setApproveError(res.message);
  }

  return (
    <section>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link to={r.audience === "owner" ? "/dashboard/progress" : "/dashboard/diary"} className="text-sm text-[#215A4B] hover:underline">
          Back
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="neutral">{r.audience === "owner" ? t("Owner summary") : t("Engineer diary")}</Pill>
          <Pill tone="neutral">{t(LANG_LABEL[r.language])}</Pill>
          {r.approvedAt
            ? <Pill tone="success">{t("Approved")}</Pill>
            : <Pill tone="review">{t("Not approved yet")}</Pill>}
          {!r.approvedAt && can(role, "engineer") && (
            <Button onClick={approve} disabled={approving}>
              {approving ? <><Spinner />{t("Approving…")}</> : t("Approve diary")}
            </Button>
          )}
          <Button onClick={() => window.print()}>{t("Print / Save as PDF")}</Button>
        </div>
      </div>
      {approveError && <div className="no-print mb-3"><Notice tone="error">{approveError}</Notice></div>}

      <Card className="print-plain">
        <article className="baas-report" lang={r.language}>
          <ReactMarkdown>{r.markdown}</ReactMarkdown>
        </article>
        <p className="mt-6 border-t border-[#DCE5DF] pt-3 text-xs text-[#596961]">
          Built from {r.captureCount ?? "the"} confirmed capture{r.captureCount === 1 ? "" : "s"} for {r.date}.
          Gemini writes the wording; code checks every number against the confirmed records. Generated {when(r.createdAt)}.
          {r.approvedAt ? ` ${t("Approved by the site engineer")} ${when(r.approvedAt)}.` : ` ${t("Not approved by the site engineer yet.")}`}
        </p>
      </Card>
    </section>
  );
}
