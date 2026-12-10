// S4 (M4): engineer site diary. Pick a day, see which captures are confirmed, generate a report.
import { t } from "../shared/i18n";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { collection, query, where } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { CaptureDoc } from "../shared/types";
import { generateReport } from "./dashboardApi";
import { today, when } from "./dates";
import { useLiveQuery } from "./live";
import type { ReportDoc } from "./types";
import { LANG_LABEL, useOutputLanguage, type Lang } from "./prefs";
import { Button, Card, Field, inputClass, Notice, PageHeader, PageState, Pill, Spinner } from "./ui";

export default function DiaryPage() {
  const navigate = useNavigate();
  const [date, setDate] = useState(today());
  const [audience, setAudience] = useState<"engineer" | "owner">("engineer");
  const [pref] = useOutputLanguage();
  const [language, setLanguage] = useState<Lang>(pref ?? "en");
  useEffect(() => { if (pref) setLanguage(pref); }, [pref]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const captures = useLiveQuery<CaptureDoc>(
    () => query(collection(db, "projects", PROJECT_ID, "captures"), where("date", "==", date)), [date]);
  const reports = useLiveQuery<ReportDoc>(
    () => query(collection(db, "projects", PROJECT_ID, "reports"), where("date", "==", date)), [date]);

  const confirmed = captures.data.filter((c) => c.status === "confirmed").length;
  const waiting = captures.data.filter((c) => c.status === "ready").length;
  const working = captures.data.filter((c) => c.status === "uploaded" || c.status === "processing").length;
  const failed = captures.data.filter((c) => c.status === "failed").length;
  const sortedReports = [...reports.data].sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));

  async function generate() {
    setBusy(true);
    setError(null);
    const r = await generateReport(date, audience, language);
    setBusy(false);
    if (r.ok) navigate(`/dashboard/reports/${r.data.reportId}`);
    else setError(r.message);
  }

  return (
    <section>
      <PageHeader title={t("Site diary")} subtitle={t("Reports use only items a supervisor confirmed. Pending and rejected items are left out.")} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("Date")}>
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={t("For")}>
            <select className={inputClass} value={audience} onChange={(e) => setAudience(e.target.value as "engineer" | "owner")}>
              <option value="engineer">{t("Engineer (full diary)")}</option>
              <option value="owner">{t("Owner (short summary)")}</option>
            </select>
          </Field>
          <Field label={t("Language")}>
            <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              <option value="en">{t(LANG_LABEL.en)}</option>
              <option value="si">{t(LANG_LABEL.si)}</option>
            </select>
          </Field>
          <Button onClick={generate} disabled={busy || confirmed === 0}>
            {busy ? <><Spinner />{t("Writing report…")}</> : t("Generate report")}
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-sm" aria-live="polite">
          {captures.loading ? <span className="text-[#596961]">{t("Checking captures…")}</span> : (
            <>
              <Pill tone="success">{t("Confirmed")}: {confirmed}</Pill>
              {waiting > 0 && <Pill tone="review">{t("Waiting for review")}: {waiting}</Pill>}
              {working > 0 && <Pill tone="processing">{t("Processing")}: {working}</Pill>}
              {failed > 0 && <Pill tone="error">{t("Failed")}: {failed}</Pill>}
            </>
          )}
        </div>
        {!captures.loading && confirmed === 0 && (
          <p className="mt-2 text-sm text-[#596961]">{t("No confirmed captures on this day yet, so there is nothing to report.")}</p>
        )}
        {captures.error && <p className="mt-2 text-sm text-[#A33139]">{captures.error}</p>}
        {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      </Card>

      <h2 className="mb-2 text-sm font-semibold text-[#596961]">{t("Reports for")} {date}</h2>
      {reports.loading ? <PageState kind="loading" /> : reports.error ? <PageState kind="error" message={reports.error} /> :
        sortedReports.length === 0 ? <PageState kind="empty" message={t("No reports for this day yet.")} /> : (
          <ul className="grid gap-2">
            {sortedReports.map((r) => (
              <li key={r.id}>
                <Link to={`/dashboard/reports/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE5DF] bg-white p-3 hover:border-[#215A4B]">
                  <span className="font-medium">{r.audience === "owner" ? t("Owner summary") : t("Engineer diary")}</span>
                  <span className="flex items-center gap-2 text-xs text-[#596961]">
                    <Pill tone="neutral">{t(LANG_LABEL[r.language])}</Pill>
                    {r.approvedAt ? <Pill tone="success">{t("Approved")}</Pill> : <Pill tone="review">{t("Not approved yet")}</Pill>}
                    {when(r.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
