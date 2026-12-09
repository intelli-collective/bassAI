// S4 (M4): materials and equipment status, built from CONFIRMED review items only (read-only).
// Materials: the latest status the supervisors confirmed for each material (running low, out, delivered...).
// Quantities stay exactly as spoken ("about 5 bags"); nothing is calculated or estimated by the AI.
import { confirmedCapturesQuery } from "./records";
import { t } from "../shared/i18n";
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { CaptureDoc, ItemDoc, Role } from "../shared/types";
import { daysBetween, isoLocal, lkr, today } from "./dates";
import { useLiveQuery } from "./live";
import type { EquipmentDoc, ReportDoc, ZoneDoc } from "./types";
import { can } from "./useProject";
import { Button, Card, PageHeader, PageState, Pill } from "./ui";

type MaterialStatus = "delivered" | "used" | "running_low" | "out" | "damaged";
interface MaterialRow { key: string; name: string; status: MaterialStatus; quantity: string | null; date: string; zoneId: string; history: number }

const LOOKBACK_DAYS = 14;
const STATUS: Record<MaterialStatus, { label: string; tone: "error" | "review" | "success" | "neutral"; rank: number }> = {
  out: { label: "Out", tone: "error", rank: 0 },
  running_low: { label: "Running low", tone: "review", rank: 1 },
  damaged: { label: "Damaged", tone: "error", rank: 2 },
  delivered: { label: "Delivered", tone: "success", rank: 3 },
  used: { label: "Used", tone: "neutral", rank: 4 },
};

/** Reads confirmed captures of the last 14 days and keeps the newest confirmed status per material. */
function useMaterials(enabled: boolean, refresh: number, onlyMine: boolean) {
  const [state, setState] = useState<{ rows: MaterialRow[]; loading: boolean; error: string | null }>({ rows: [], loading: true, error: null });

  useEffect(() => {
    if (!enabled) { setState({ rows: [], loading: false, error: null }); return; }
    let live = true;
    (async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        const from = new Date();
        from.setDate(from.getDate() - LOOKBACK_DAYS);
        const fromIso = isoLocal(from);
        const caps = await getDocs(confirmedCapturesQuery(onlyMine));
        const recent = caps.docs.filter((c) => (c.data() as CaptureDoc).date >= fromIso);
        const latest = new Map<string, MaterialRow>();
        for (const c of recent) {
          const cap = c.data() as CaptureDoc;
          const items = await getDocs(query(collection(c.ref, "items"), where("type", "==", "material")));
          for (const it of items.docs) {
            const item = it.data() as ItemDoc;
            if (item.reviewState !== "confirmed" && item.reviewState !== "edited") continue;
            const d = { ...item.data, ...(item.editedData ?? {}) } as { name?: string; status?: MaterialStatus; quantity?: string | null };
            if (!d.name || !d.status || !(d.status in STATUS)) continue;
            const key = d.name.trim().toLowerCase();
            const prev = latest.get(key);
            const row: MaterialRow = { key, name: d.name.trim(), status: d.status, quantity: d.quantity ?? null, date: cap.date, zoneId: cap.zoneId, history: (prev?.history ?? 0) + 1 };
            if (!prev || cap.date >= prev.date) latest.set(key, row);
            else prev.history += 1;
          }
        }
        const rows = [...latest.values()].sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank || b.date.localeCompare(a.date));
        if (live) setState({ rows, loading: false, error: null });
      } catch (e) {
        const err = e as { code?: string; message: string };
        if (live) setState({ rows: [], loading: false, error: err.code === "permission-denied" ? "You don't have access to site records." : err.message });
      }
    })();
    return () => { live = false; };
  }, [enabled, refresh, onlyMine]);

  return state;
}

export default function MaterialsPage({ role }: { role: Role }) {
  const [refresh, setRefresh] = useState(0);
  const canReadRecords = can(role, "engineer", "supervisor"); // owners can't read capture items (C6)
  const materials = useMaterials(canReadRecords, refresh, role === "supervisor");
  const equipment = useLiveQuery<EquipmentDoc>(() => collection(db, "projects", PROJECT_ID, "equipment"), []);
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);
  // Owners can't read capture items (C6): use the code-computed snapshot from the latest report instead.
  const reports = useLiveQuery<ReportDoc>(() => (canReadRecords ? null : collection(db, "projects", PROJECT_ID, "reports")), [canReadRecords]);
  const latestSnap = [...reports.data].filter((r) => r.snapshot).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))[0];
  const ownerShort = latestSnap?.snapshot?.materialsShort ?? [];
  const zoneName = (id: string) => zones.data.find((z) => z.id === id)?.name ?? id;
  const now = today();

  const urgent = canReadRecords ? materials.rows.filter((m) => m.status === "out" || m.status === "running_low").length : ownerShort.length;
  const rented = equipment.data.filter((e) => e.ownership === "rented");
  const idle = rented.filter((e) => e.lastUsedDate && daysBetween(e.lastUsedDate, now) >= 3);
  const idleCost = idle.reduce((sum, e) => sum + daysBetween(e.lastUsedDate as string, now) * (e.dailyRate ?? 0), 0);

  return (
    <section>
      <PageHeader
        title={t("Materials & equipment")}
        subtitle={t("From what supervisors said and confirmed in the last 14 days. Quantities are shown as spoken, never estimated.")}
        actions={canReadRecords ? <Button variant="secondary" onClick={() => setRefresh((n) => n + 1)}>{t("Refresh")}</Button> : undefined}
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        <Card><p className="text-xs text-[#596961]">{t("Materials to reorder")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{(canReadRecords ? materials.loading : reports.loading) ? "…" : urgent}</p></Card>
        <Card><p className="text-xs text-[#596961]">{t("Rented items idle 3+ days")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{equipment.loading ? "…" : idle.length}</p></Card>
        <Card><p className="text-xs text-[#596961]">{t("Rent paid for idle equipment")}</p><p className="mt-1 text-lg font-semibold sm:text-2xl">{equipment.loading ? "…" : lkr(idleCost)}</p></Card>
      </div>

      <h2 className="mb-2 text-sm font-semibold text-[#596961]">{t("Materials")}</h2>
      {!canReadRecords ? (reports.loading ? <PageState kind="loading" /> : ownerShort.length === 0 ? <PageState kind="empty" message={latestSnap ? `Nothing running short on the ${latestSnap.date} report.` : "Appears after the first daily report."} /> : (
            <ul className="mb-6 grid gap-2 md:grid-cols-2">
              {ownerShort.map((m) => (
                <li key={m.name}>
                  <Card className="flex items-start justify-between gap-3 border-l-4 border-l-[#A33139]">
                    <div><p className="font-medium">{m.name}</p><p className="text-xs text-[#596961]">From the {latestSnap?.date} report</p></div>
                    <Pill tone={m.status === "out" ? "error" : "review"}>{m.status === "out" ? t("Out") : t("Running low")}</Pill>
                  </Card>
                </li>
              ))}
            </ul>
          )) :
        materials.loading ? <PageState kind="loading" /> : materials.error ? <PageState kind="error" message={materials.error} /> :
          materials.rows.length === 0 ? <PageState kind="empty" message={t("No materials confirmed in the last two weeks.")} /> : (
            <ul className="mb-6 grid gap-2 md:grid-cols-2">
              {materials.rows.map((m) => (
                <li key={m.key}>
                  <Card className={`flex items-start justify-between gap-3 ${m.status === "out" || m.status === "running_low" ? "border-l-4 border-l-[#A33139]" : ""}`}>
                    <div>
                      <p className="font-medium">{m.name.charAt(0).toUpperCase() + m.name.slice(1)}</p>
                      <p className="text-xs text-[#596961]">
                        {m.quantity ? `“${m.quantity}” · ` : ""}{m.date} · {zoneName(m.zoneId)}{m.history > 1 ? ` · mentioned ${m.history} times` : ""}
                      </p>
                    </div>
                    <Pill tone={STATUS[m.status].tone}>{t(STATUS[m.status].label)}</Pill>
                  </Card>
                </li>
              ))}
            </ul>
          )}

      <h2 className="mb-2 mt-6 text-sm font-semibold text-[#596961]">{t("Equipment")}</h2>
      {equipment.loading ? <PageState kind="loading" /> : equipment.error ? <PageState kind="error" message={equipment.error} /> :
        equipment.data.length === 0 ? <PageState kind="empty" message={t("No equipment set up.")} /> : (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-[#F6F8F7] text-left text-xs text-[#596961]">
                <tr><th className="px-3 py-2">{t("Equipment")}</th><th className="px-3 py-2">{t("Ownership")}</th><th className="px-3 py-2">{t("Last used")}</th><th className="px-3 py-2 text-right">{t("Idle")}</th><th className="px-3 py-2 text-right">{t("Idle rent")}</th></tr>
              </thead>
              <tbody>
                {[...equipment.data].sort((a, b) => a.id.localeCompare(b.id)).map((e) => {
                  const days = e.lastUsedDate ? daysBetween(e.lastUsedDate, now) : null;
                  const isIdle = e.ownership === "rented" && days !== null && days >= 3;
                  return (
                    <tr key={e.id} className="border-t border-[#DCE5DF]">
                      <td className="px-3 py-2 font-medium">{e.name}<span className="block text-xs font-normal text-[#596961]">{e.id}</span></td>
                      <td className="px-3 py-2"><Pill tone={e.ownership === "rented" ? "processing" : "neutral"}>{e.ownership === "rented" ? `Rented · ${lkr(e.dailyRate ?? 0)}/day` : "Owned"}</Pill></td>
                      <td className="px-3 py-2">{e.lastUsedDate ?? "—"}</td>
                      <td className="px-3 py-2 text-right">{days === null ? "—" : isIdle ? <Pill tone="review">{days} days</Pill> : days === 0 ? "Used today" : `${days} day${days === 1 ? "" : "s"}`}</td>
                      <td className="px-3 py-2 text-right">{isIdle ? lkr(days! * (e.dailyRate ?? 0)) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-3 py-2 text-xs text-[#596961]">{t("Idle rent = days since last confirmed use × daily rent (calculated by code).")}</p>
          </Card>
        )}
    </section>
  );
}
