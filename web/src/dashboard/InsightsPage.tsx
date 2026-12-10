// S4 (M4): owner insights. Arranged to answer, in order: Is the project on track? What should I decide?
// How are we doing against the plan? What do the trends say? Everything comes from confirmed records.
import { t } from "../shared/i18n";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc, Role } from "../shared/types";
import { generateReport } from "./dashboardApi";
import { useOutputLanguage } from "./prefs";
import { BarChart, HBarChart, LineChart, PlanTimeline, SERIES } from "./charts";
import { daysBetween, isoLocal, lkr, today, when } from "./dates";
import { useLiveQuery } from "./live";
import type { EquipmentDoc, Milestone, ReportDoc, ZoneDoc } from "./types";
import { can, useProject } from "./useProject";
import { Button, Card, Notice, PageHeader, PageState, Pill, Spinner } from "./ui";

type MState = "done" | "late" | "due_soon" | "on_track";
const M_LABEL: Record<MState, { label: string; tone: "success" | "error" | "review" | "neutral" }> = {
  done: { label: "Done", tone: "success" }, late: { label: "Late", tone: "error" },
  due_soon: { label: "Due soon", tone: "review" }, on_track: { label: "On track", tone: "neutral" },
};
const ZONE_LABEL: Record<string, string> = {
  completed: "Work completed", in_progress: "In progress", started: "Started", no_record: "No record yet",
};

function mState(m: Milestone, now: string): MState {
  if (m.doneAt) return "done";
  if (!m.due) return "on_track";
  const left = daysBetween(now, m.due);
  return left < 0 ? "late" : left <= 7 ? "due_soon" : "on_track";
}

function lastNDays(n: number, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${end}T00:00:00`);
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate() - i); out.push(isoLocal(x)); }
  return out;
}

type Defect = DefectDoc & { openedAt?: string; fixedAt?: string | null };

export default function InsightsPage({ role }: { role: Role }) {
  const { project } = useProject();
  const now = today();
  const [lang] = useOutputLanguage();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function makeOwnerSummary() {
    setBusy(true); setMsg(null);
    const r = await generateReport(now, "owner", lang ?? "en");
    setBusy(false);
    setMsg(r.ok ? { tone: "success", text: "Owner summary created. Suggestions are up to date." }
      : { tone: "error", text: r.message.includes("No confirmed") ? `No confirmed walks on ${now} yet. Confirm today's walks first, or create it from Site diary for another date.` : r.message });
  }
  const reports = useLiveQuery<ReportDoc>(() => collection(db, "projects", PROJECT_ID, "reports"), []);
  const defects = useLiveQuery<Defect>(() => collection(db, "projects", PROJECT_ID, "defects"), []);
  const equipment = useLiveQuery<EquipmentDoc>(() => collection(db, "projects", PROJECT_ID, "equipment"), []);
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);

  const milestones = useMemo(() => (project?.milestones ?? [])
    .map((m) => ({ ...m, state: mState(m, now) }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999")), [project, now]);
  const late = milestones.filter((m) => m.state === "late");
  const soon = milestones.filter((m) => m.state === "due_soon");
  const done = milestones.filter((m) => m.state === "done").length;

  // Latest report per date (any audience) carries the code-computed snapshot.
  const byDate = useMemo(() => {
    const map = new Map<string, ReportDoc & { id: string }>();
    for (const r of reports.data) {
      if (!r.snapshot) continue;
      const prev = map.get(r.date);
      if (!prev || (r.createdAt?.seconds ?? 0) > (prev.createdAt?.seconds ?? 0)) map.set(r.date, r);
    }
    return map;
  }, [reports.data]);
  const latestOwner = useMemo(() => [...reports.data].filter((r) => r.audience === "owner")
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))[0], [reports.data]);
  const latestSnap = useMemo(() => [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))[0], [byDate]);

  const days = lastNDays(14, now);
  const openSeries = days.map((d) => defects.data.filter((x) => (x.openedAt ?? "") <= d && (!x.fixedAt || x.fixedAt > d)).length);
  const fixedSeries = days.map((d) => defects.data.filter((x) => x.fixedAt && x.fixedAt <= d).length);
  const reportDays = [...byDate.keys()].sort().slice(-14);
  const crew = reportDays.map((d) => byDate.get(d)?.snapshot?.attendance.recorded ?? 0);

  const idle = equipment.data.filter((e) => e.ownership === "rented" && e.lastUsedDate && daysBetween(e.lastUsedDate, now) >= 3);
  const idleCost = idle.reduce((s, e) => s + daysBetween(e.lastUsedDate as string, now) * (e.dailyRate ?? 0), 0);
  const openNow = defects.data.filter((d) => d.status === "open").length;
  const short = latestSnap?.snapshot?.materialsShort ?? [];

  const zoneRows = zones.data
    .map((z) => ({ label: z.name, values: [defects.data.filter((d) => d.zoneId === z.id && d.status === "open").length, defects.data.filter((d) => d.zoneId === z.id && d.status === "fixed").length] }))
    .filter((r) => r.values[0] + r.values[1] > 0)
    .sort((a, b) => b.values[0] - a.values[0] || b.values[1] - a.values[1]);
  const idleRows = idle
    .map((e) => ({ label: e.name, values: [daysBetween(e.lastUsedDate as string, now) * (e.dailyRate ?? 0)] }))
    .sort((a, b) => b.values[0] - a.values[0]);
  const planItems = milestones.filter((m) => m.due).map((m) => ({ name: m.name, due: m.due as string, state: m.state, doneAt: m.doneAt }));

  const verdict = late.length > 0
    ? { tone: "error" as const, icon: "!", title: "Behind plan", text: `${t("Milestones past due")}: ${late.length}.` }
    : soon.length > 0 || idle.length > 0 || short.length > 0
      ? { tone: "review" as const, icon: "•", title: "Needs attention", text: [soon.length && `${t("Milestones due this week")}: ${soon.length}`, idle.length && `${t("Rented items idle")}: ${idle.length}`, short.length && `${t("Materials running short")}: ${short.length}`].filter(Boolean).join(" · ") }
      : { tone: "success" as const, icon: "✓", title: "On track", text: t("No late milestones, idle rent or material shortages.") };

  const loading = reports.loading || defects.loading || equipment.loading || zones.loading;
  if (loading) return <PageState kind="loading" message={t("Reading the project's records…")} />;

  return (
    <section>
      <PageHeader title={t("Insights")} subtitle={t("Built only from records the site team confirmed. Numbers are counted by code.")} />

      {/* 1. The answer first */}
      <div className={`insight-verdict tone-${verdict.tone} mb-4`}>
        <span className="insight-icon" aria-hidden="true">{verdict.icon}</span>
        <div>
          <p className="text-lg font-semibold">{t(verdict.title)}</p>
          <p className="text-sm">{verdict.text}</p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Stat label={t("Milestones done")} value={milestones.length ? `${done} of ${milestones.length}` : "—"} />
        <Stat label={t("Open defects")} value={String(openNow)} />
        <Stat label={t("Idle rent so far")} value={lkr(idleCost)} />
        <Stat label={t("Workers on last report")} value={latestSnap?.snapshot ? String(latestSnap.snapshot.attendance.recorded) : "—"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* 2. Decisions */}
        <Card className="insight-ai">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{t("Decisions for you")}</h2>
            <div className="flex items-center gap-2">
              {can(role, "engineer") && (
                <Button variant="secondary" onClick={makeOwnerSummary} disabled={busy}>
                  {busy ? <><Spinner />{t("Updating…")}</> : latestOwner?.decisions?.length ? t("Refresh for today") : t("Create owner summary")}
                </Button>
              )}
              <Pill tone="processing">{t("AI suggestion")}</Pill>
            </div>
          </div>
          {msg && <div className="mb-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
          {latestOwner?.decisions?.length ? (
            <>
              <ol className="grid gap-2">
                {latestOwner.decisions.map((d, i) => (
                  <li key={i} className="flex gap-3 rounded-lg bg-[#F6F8F7] p-3 text-sm"><span className="insight-step">{i + 1}</span><span>{d}</span></li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-[#596961]">
                {t("From the owner summary of")} {latestOwner.date}. {t("Gemini suggests; every number is checked against the records by code. You decide.")}
              </p>
            </>
          ) : (
            <p className="text-sm text-[#596961]">
              {can(role, "engineer") ? "No suggestions yet. Click “Create owner summary” to write today's summary and suggestions from the confirmed walks." : "Suggestions appear when your engineer publishes the next owner summary."}
            </p>
          )}
        </Card>

        {/* 3. Against the plan */}
        <Card>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">{t("Plan")}</h2>
            {milestones.length > 0 && <span className="text-xs text-[#596961]">{done} of {milestones.length} milestones done</span>}
          </div>
          {planItems.length === 0 ? (
            <p className="text-sm text-[#596961]">{t("No milestones set yet. The project admin adds them (name, zone, due date) to the project in Firebase, and they appear here against today.")}</p>
          ) : <PlanTimeline items={planItems} today={now} />}
        </Card>
      </div>

      {/* 4. Trends and where the problems are */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <LineChart title={t("Defects, last 14 days")} caption={t("Open defects each day, and how many have been fixed in total.")}
          labels={days} series={[{ name: t("Open"), color: SERIES.open, values: openSeries }, { name: t("Fixed"), color: SERIES.done, values: fixedSeries }]} />
        <HBarChart title={t("Defects by zone")} caption={t("Where problems are, most open first.")} rows={zoneRows}
          series={[{ name: t("Open"), color: SERIES.open }, { name: t("Fixed"), color: SERIES.done }]} empty={t("No defects recorded.")} />
        {reportDays.length > 0 ? (
          <BarChart title={t("Workers on site")} caption={t("Workers recorded on each reported day.")} labels={reportDays} values={crew} name={t("Workers")} />
        ) : (
          <Card><p className="font-semibold">{t("Workers on site")}</p><p className="mt-1 text-sm text-[#596961]">{t("Appears after the first daily report.")}</p></Card>
        )}
        <HBarChart title={t("Idle rent by item")} caption={t("Rented equipment unused for 3+ days: days idle × daily rent.")} rows={idleRows}
          series={[{ name: t("Idle rent"), color: SERIES.open }]} format={lkr} empty={t("No rented equipment is idle. Good.")} />
      </div>

      {/* 5. Where */}
      {latestSnap?.snapshot?.zones?.length ? (
        <Card className="mt-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">{t("Zones")}</h2>
            <span className="text-xs text-[#596961]">As of {latestSnap.date} · updated {when(latestSnap.createdAt)}</span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {latestSnap.snapshot.zones.map((z) => (
              <li key={z.zoneId} className="flex items-start justify-between gap-3 rounded-lg bg-[#F6F8F7] p-3">
                <div>
                  <p className="text-sm font-medium">{z.name}</p>
                  <p className="text-xs text-[#596961]">{z.latest ? `${z.latest} (${z.lastDate})` : t("No work confirmed in the last 30 days")}</p>
                </div>
                <Pill tone={z.state === "completed" ? "success" : z.state === "no_record" ? "neutral" : "processing"}>{t(ZONE_LABEL[z.state] ?? z.state)}</Pill>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <p className="no-print mt-4 text-xs text-[#596961]">
        {t("Full written summary")}: <Link to="/dashboard/progress" className="text-[#215A4B] hover:underline">{t("Owner summary")}</Link>
      </p>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="text-xs text-[#596961]">{label}</p>
      <p className="mt-1 text-lg font-semibold sm:text-2xl">{value}</p>
    </Card>
  );
}
