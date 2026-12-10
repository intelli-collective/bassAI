// S4 (M4): weekly pay sheet (computed by code in S3's route) and WhatsApp messages for workers.
import { t } from "../shared/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { collection, doc } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { WorkerDoc } from "../shared/types";
import { generatePaySheet, getWorkerMessage } from "./dashboardApi";
import { lkr, mondayOf, today, when } from "./dates";
import { useLiveDoc, useLiveQuery } from "./live";
import type { PaySheetDoc } from "./types";
import { LANG_LABEL, useOutputLanguage, type Lang } from "./prefs";
import { Button, Card, Field, inputClass, Notice, PageHeader, PageState, Spinner } from "./ui";

type Preview = { workerId: string; name: string; text: string; link: string };

export default function PayPage() {
  const [week, setWeek] = useState(mondayOf(today()));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [pref] = useOutputLanguage();
  const lang: Lang = pref ?? "en";

  const sheet = useLiveDoc<PaySheetDoc>(() => doc(db, "projects", PROJECT_ID, "paySheets", week), [week]);
  const workers = useLiveQuery<WorkerDoc>(() => collection(db, "projects", PROJECT_ID, "workers"), []);
  const worker = (id: string) => workers.data.find((w) => w.id === id);

  async function generate() {
    setBusy(true);
    setNotice(null);
    const r = await generatePaySheet(week);
    setBusy(false);
    setNotice(r.ok ? { tone: "success", text: `Pay sheet ready. Total ${lkr(r.data.total)}.` } : { tone: "error", text: r.message });
  }

  async function openMessage(workerId: string) {
    setLoadingMsg(workerId);
    setNotice(null);
    const r = await getWorkerMessage(workerId, week, lang);
    setLoadingMsg(null);
    if (r.ok) setPreview({ workerId, name: worker(workerId)?.name ?? workerId, ...r.data });
    else setNotice({ tone: "error", text: r.message });
  }

  const rows = sheet.data?.rows ?? [];

  /** CSV for the site office / accountant. Opens in Excel. */
  function downloadCsv() {
    if (!sheet.data) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ["Worker ID", "Name", "Trade", "Full days", "Half days", "Days", "Daily rate (LKR)", "Amount (LKR)"].map(esc).join(","),
      ...rows.map((r) => [r.workerId, worker(r.workerId)?.name ?? "", worker(r.workerId)?.trade ?? "", r.fullDays, r.halfDays, r.days, r.rate, r.amount].map(esc).join(",")),
      ["", "Total", "", "", "", "", "", sheet.data.total].map(esc).join(","),
    ];
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: `pay-sheet-${week}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section>
      <PageHeader
        title={t("Pay & WhatsApp")}
        subtitle={t("Pay is calculated by code from confirmed attendance: days = full days + ½ × half days; amount = days × daily rate.")}
        actions={sheet.data && rows.length > 0 ? (
          <>
            <Button variant="secondary" onClick={() => window.print()}>{t("Print")}</Button>
            <Button variant="secondary" onClick={downloadCsv}>{t("Download CSV")}</Button>
            <Link to="/dashboard/pay/slips" className="inline-flex min-h-[40px] items-center rounded-lg border border-[#DCE5DF] bg-white px-4 text-sm font-medium text-[#18241F] hover:bg-[#F6F8F7]">{t("Monthly slips")}</Link>
          </>
        ) : (
          <Link to="/dashboard/pay/slips" className="inline-flex min-h-[40px] items-center rounded-lg border border-[#DCE5DF] bg-white px-4 text-sm font-medium text-[#18241F] hover:bg-[#F6F8F7]">{t("Monthly slips")}</Link>
        )}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("Week starting (Monday)")}>
            <input type="date" className={inputClass} value={week} onChange={(e) => setWeek(mondayOf(e.target.value || today()))} />
          </Field>
          <Button onClick={generate} disabled={busy}>{busy ? <><Spinner />{t("Calculating…")}</> : sheet.data ? t("Recalculate pay sheet") : t("Generate pay sheet")}</Button>
        </div>
        {sheet.data?.generatedAt && <p className="mt-2 text-xs text-[#596961]">{t("Last generated")} {when(sheet.data.generatedAt)}</p>}
        {notice && <div className="mt-3"><Notice tone={notice.tone}>{notice.text}</Notice></div>}
      </Card>

      {sheet.loading ? <PageState kind="loading" /> : sheet.error ? <PageState kind="error" message={sheet.error} /> :
        !sheet.data ? <PageState kind="empty" message={t("No pay sheet for this week yet. Generate one after supervisors confirm attendance.")} /> :
          rows.length === 0 ? <PageState kind="empty" message={t("No confirmed attendance in this week.")} /> : (
            <>
            <Card className="mb-4 border-[#215A4B] bg-[#E2F0E9]">
              <p className="text-sm text-[#215A4B]">{t("Total to hand to the supervisor for distribution")} · {t("week of")} {week}</p>
              <p className="mt-1 text-2xl font-semibold text-[#18241F]">{lkr(sheet.data.total)}</p>
              <p className="mt-1 text-xs text-[#596961]">
                {t("Each worker also gets their own days and amount on WhatsApp, so everyone can check they were paid correctly.")}
              </p>
            </Card>
            <Card className="print-plain relative overflow-x-auto p-0">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">{t("Pay sheet for the week starting")} {week}</caption>
                <thead className="bg-[#F6F8F7] text-left text-xs text-[#596961]">
                  <tr>
                    <th className="px-3 py-2">{t("Worker")}</th><th className="px-3 py-2 text-right">{t("Full")}</th>
                    <th className="px-3 py-2 text-right">{t("Half")}</th><th className="px-3 py-2 text-right">{t("Days")}</th>
                    <th className="px-3 py-2 text-right">{t("Rate")}</th><th className="px-3 py-2 text-right">{t("Amount")}</th>
                    <th className="no-print px-3 py-2"><span className="sr-only">{t("Message")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.workerId} className="border-t border-[#DCE5DF]">
                      <td className="px-3 py-2">
                        <span className="font-medium">{worker(r.workerId)?.name ?? r.workerId}</span>
                        <span className="block text-xs text-[#596961]">{r.workerId} · {worker(r.workerId)?.trade ?? ""}</span>
                      </td>
                      <td className="px-3 py-2 text-right">{r.fullDays}</td>
                      <td className="px-3 py-2 text-right">{r.halfDays}</td>
                      <td className="px-3 py-2 text-right">{r.days}</td>
                      <td className="px-3 py-2 text-right">{lkr(r.rate)}</td>
                      <td className="px-3 py-2 text-right font-medium">{lkr(r.amount)}</td>
                      <td className="no-print px-3 py-2 text-right">
                        <Button variant="secondary" onClick={() => openMessage(r.workerId)} disabled={loadingMsg !== null}>
                          {loadingMsg === r.workerId ? <><Spinner />{t("Writing…")}</> : "WhatsApp"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#DCE5DF] font-semibold">
                    <td className="px-3 py-2" colSpan={5}>{t("Total")}</td>
                    <td className="px-3 py-2 text-right">{lkr(sheet.data.total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </Card>
            </>
          )}

      {preview && (
        <Card className="baas-pop mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Message for {preview.name} <span className="text-xs font-normal text-[#596961]">({t(LANG_LABEL[lang])})</span></h2>
            <button className="text-sm text-[#596961] hover:text-[#18241F]" onClick={() => setPreview(null)} aria-label={t("Close message preview")}>{t("Close")}</button>
          </div>
          <p lang={lang} className="whitespace-pre-wrap rounded-lg bg-[#E2F0E9] p-3 text-[15px] leading-relaxed">{preview.text}</p>
          <p className="mt-2 text-xs text-[#596961]">{t("Gemini writes the words; the numbers come from the pay sheet and are checked by code.")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={preview.link} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center rounded-lg bg-[#215A4B] px-4 text-sm font-medium text-white hover:bg-[#1a4a3d]">
              Open in WhatsApp
            </a>
            <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(preview.text)}>{t("Copy text")}</Button>
          </div>
        </Card>
      )}
    </section>
  );
}
