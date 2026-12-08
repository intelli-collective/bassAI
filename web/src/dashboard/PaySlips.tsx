// S4 (M4): monthly pay slips, one per worker, added up by code from the weekly pay sheets (S3).
// A week belongs to the month its Monday falls in. Printable in English or Sinhala.
import { t } from "../shared/i18n";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, query, where } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { WorkerDoc } from "../shared/types";
import { lkr, today } from "./dates";
import { useLiveQuery } from "./live";
import type { PaySheetDoc } from "./types";
import { LANG_LABEL, useOutputLanguage, type Lang } from "./prefs";
import { useProject } from "./useProject";
import { Button, Card, Field, inputClass, PageHeader, PageState } from "./ui";

const T = {
  en: {
    title: "Monthly pay slip", worker: "Worker", week: "Week starting", days: "Days", rate: "Daily rate", amount: "Amount",
    total: "Total for the month", basis: "Calculated by code from attendance confirmed by the site supervisor.",
    paidBy: "Paid through supervisor", sign: "Worker's signature", date: "Date",
  },
  si: {
    title: "මාසික වැටුප් පත්‍රිකාව", worker: "සේවකයා", week: "සතිය ආරම්භය", days: "දින", rate: "දෛනික වැටුප", amount: "මුදල",
    total: "මාසයේ මුළු මුදල", basis: "අඩවි අධීක්ෂක තහවුරු කළ පැමිණීම අනුව පද්ධතිය මගින් ගණනය කර ඇත.",
    paidBy: "ගෙවූ අධීක්ෂක", sign: "සේවකයාගේ අත්සන", date: "දිනය",
  },
};

interface Slip {
  workerId: string; name: string; trade: string; days: number; amount: number;
  weeks: { week: string; days: number; rate: number; amount: number }[];
}

function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return [`${month}-01`, `${next}-01`];
}

export default function PaySlips() {
  const { project } = useProject();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [pref] = useOutputLanguage();
  const [lang, setLang] = useState<Lang>(pref ?? "en");
  useEffect(() => { if (pref) setLang(pref); }, [pref]);
  const [start, end] = monthRange(month);
  const L = T[lang];

  const sheets = useLiveQuery<PaySheetDoc>(() => query(
    collection(db, "projects", PROJECT_ID, "paySheets"), where("weekStart", ">=", start), where("weekStart", "<", end)), [start, end]);
  const workers = useLiveQuery<WorkerDoc>(() => collection(db, "projects", PROJECT_ID, "workers"), []);

  const slips = useMemo<Slip[]>(() => {
    const by = new Map<string, Slip>();
    for (const s of [...sheets.data].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
      for (const r of s.rows ?? []) {
        const w = workers.data.find((x) => x.id === r.workerId);
        const slip = by.get(r.workerId) ?? { workerId: r.workerId, name: w?.name ?? r.workerId, trade: w?.trade ?? "", days: 0, amount: 0, weeks: [] };
        slip.days += r.days;
        slip.amount += r.amount;
        slip.weeks.push({ week: s.weekStart, days: r.days, rate: r.rate, amount: r.amount });
        by.set(r.workerId, slip);
      }
    }
    return [...by.values()].sort((a, b) => a.workerId.localeCompare(b.workerId));
  }, [sheets.data, workers.data]);

  const monthLabel = new Date(`${start}T00:00:00`).toLocaleDateString(lang === "si" ? "si-LK" : "en-LK", { month: "long", year: "numeric" });

  return (
    <section>
      <Link to="/dashboard/pay" className="no-print mb-3 inline-block text-sm text-[#215A4B] hover:underline">{t("Back to weekly pay")}</Link>
      <PageHeader
        title={t("Monthly pay slips")}
        subtitle={t("One slip per worker, added up from the weekly pay sheets of the month. Print and hand over with the wages.")}
        actions={slips.length > 0 ? <Button onClick={() => window.print()}>{t("Print slips")}</Button> : undefined}
      />

      <Card className="no-print mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("Month")}>
            <input type="month" className={inputClass} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </Field>
          <Field label={t("Slip language")}>
            <select className={inputClass} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="en">{t(LANG_LABEL.en)}</option>
              <option value="si">{t(LANG_LABEL.si)}</option>
            </select>
          </Field>
          <p className="text-xs text-[#596961]">{t("Weekly pay sheets found")}: {sheets.data.length}</p>
        </div>
      </Card>

      {sheets.loading || workers.loading ? <PageState kind="loading" /> : sheets.error ? <PageState kind="error" message={sheets.error} /> :
        slips.length === 0 ? <PageState kind="empty" message={t("No weekly pay sheets in this month yet. Generate them on the weekly pay page first.")} /> : (
          <div className="slip-sheet grid gap-4 md:grid-cols-2" lang={lang}>
            {slips.map((s) => (
              <article key={s.workerId} className="slip rounded-xl border border-[#DCE5DF] bg-white p-5">
                <header className="mb-3 border-b-2 border-[#215A4B] pb-2">
                  <p className="text-xs text-[#596961]">{project?.name ?? ""}</p>
                  <h2 className="text-base font-semibold">{L.title}: {monthLabel}</h2>
                </header>
                <p className="mb-3 text-sm">
                  <span className="text-[#596961]">{L.worker}: </span>
                  <span className="font-semibold">{s.name}</span> ({s.workerId}{s.trade ? `, ${s.trade}` : ""})
                </p>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-[#596961]">
                    <tr><th className="py-1">{L.week}</th><th className="py-1 text-right">{L.days}</th><th className="py-1 text-right">{L.rate}</th><th className="py-1 text-right">{L.amount}</th></tr>
                  </thead>
                  <tbody>
                    {s.weeks.map((w) => (
                      <tr key={w.week} className="border-t border-[#DCE5DF]">
                        <td className="py-1">{w.week}</td><td className="py-1 text-right">{w.days}</td>
                        <td className="py-1 text-right">{lkr(w.rate)}</td><td className="py-1 text-right">{lkr(w.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[#18241F] font-semibold">
                      <td className="py-1.5">{L.total}</td><td className="py-1.5 text-right">{s.days}</td><td />
                      <td className="py-1.5 text-right">{lkr(s.amount)}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="mt-3 text-xs text-[#596961]">{L.basis}</p>
                <div className="mt-5 grid grid-cols-2 gap-4 text-xs text-[#596961]">
                  <p className="border-t border-dashed border-[#596961] pt-1">{L.paidBy}</p>
                  <p className="border-t border-dashed border-[#596961] pt-1">{L.sign} / {L.date}</p>
                </div>
              </article>
            ))}
          </div>
        )}
    </section>
  );
}
