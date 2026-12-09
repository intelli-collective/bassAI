// S4 (M4): one report, rendered from Markdown. "Print / Save as PDF" uses the browser (pdfPath stays null).
import { t } from "../shared/i18n";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { doc } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import { when } from "./dates";
import { useLiveDoc } from "./live";
import type { ReportDoc } from "./types";
import { LANG_LABEL } from "./prefs";
import { Button, Card, PageState, Pill } from "./ui";

export default function ReportView() {
  const { reportId = "" } = useParams();
  const report = useLiveDoc<ReportDoc>(() => doc(db, "projects", PROJECT_ID, "reports", reportId), [reportId]);

  if (report.loading) return <PageState kind="loading" message={t("Loading report…")} />;
  if (report.error) return <PageState kind="error" message={report.error} />;
  if (!report.data) return <PageState kind="error" message={t("This report doesn't exist.")} />;
  const r = report.data;

  return (
    <section>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link to={r.audience === "owner" ? "/dashboard/progress" : "/dashboard/diary"} className="text-sm text-[#215A4B] hover:underline">
          Back
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="neutral">{r.audience === "owner" ? t("Owner summary") : t("Engineer diary")}</Pill>
          <Pill tone="neutral">{t(LANG_LABEL[r.language])}</Pill>
          <Button onClick={() => window.print()}>{t("Print / Save as PDF")}</Button>
        </div>
      </div>

      <Card className="print-plain">
        <article className="baas-report" lang={r.language}>
          <ReactMarkdown>{r.markdown}</ReactMarkdown>
        </article>
        <p className="mt-6 border-t border-[#DCE5DF] pt-3 text-xs text-[#596961]">
          Built from {r.captureCount ?? "the"} confirmed capture{r.captureCount === 1 ? "" : "s"} for {r.date}.
          Gemini writes the wording; code checks every number against the confirmed records. Generated {when(r.createdAt)}.
        </p>
      </Card>
    </section>
  );
}
