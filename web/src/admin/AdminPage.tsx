// S4 (M4): project setup, read-only for the demo (data comes from contracts/seed via S3's seed script).
// Zones show printable QR codes (baas:{pid}:{zoneId}) that supervisors scan before recording.
import { t, useLanguage } from "../shared/i18n";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { collection } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "../shared/firebase";
import type { WorkerDoc } from "../shared/types";
import { daysBetween, lkr, today } from "../dashboard/dates";
import { useLiveQuery } from "../dashboard/live";
import type { EquipmentDoc, ZoneDoc } from "../dashboard/types";
import { can, useProject } from "../dashboard/useProject";
import { Button, Card, PageHeader, PageState, Pill } from "../dashboard/ui";
import "../dashboard/dashboard.css";

type Tab = "zones" | "workers" | "equipment" | "milestones" | "members";
const TABS: { id: Tab; label: string }[] = [
  { id: "zones", label: "Zones & QR" }, { id: "workers", label: "Workers & rates" },
  { id: "equipment", label: "Equipment" }, { id: "milestones", label: "Milestones" }, { id: "members", label: "Team" },
];
const ROLE_HINT: Record<"admin" | "engineer" | "supervisor" | "owner", string> = {
  admin: "Sets up the project and can do everything.",
  engineer: "Reads all records, writes reports, runs pay.",
  supervisor: "Records walks and confirms what the AI found.",
  owner: "Sees progress, defects and decisions. No pay details.",
};
const th = "px-3 py-2 text-left text-xs text-[#596961]";
const td = "px-3 py-2 border-t border-[#DCE5DF]";

export default function AdminPage() {
  const { loading, role, project, error } = useProject();
  useLanguage(); // re-render on language change
  const [tab, setTab] = useState<Tab>("zones");
  const allowed = can(role, "engineer"); // admin edits; engineer may view. Owner/supervisor can't read the roster.

  const zones = useLiveQuery<ZoneDoc>(() => (allowed ? collection(db, "projects", PROJECT_ID, "zones") : null), [allowed]);
  const workers = useLiveQuery<WorkerDoc>(() => (allowed ? collection(db, "projects", PROJECT_ID, "workers") : null), [allowed]);
  const equipment = useLiveQuery<EquipmentDoc>(() => (allowed ? collection(db, "projects", PROJECT_ID, "equipment") : null), [allowed]);

  if (loading) return <PageState kind="loading" message={t("Loading your project…")} />;
  if (error || !role) return <PageState kind="error" message={error ?? "No role on this project."} />;
  if (!allowed) return <PageState kind="error" message={t("Only the project admin and engineers can open project setup.")} />;

  const byId = <T,>(a: T & { id: string }, b: T & { id: string }) => a.id.localeCompare(b.id);
  const now = today();

  return (
    <section className="baas-s4 mx-auto max-w-6xl">
      <PageHeader
        title={t("Project setup")}
        subtitle={<>{project?.name} · {t("Read-only for the demo: data is loaded from the seed.")} <Pill tone="neutral">{role}</Pill></>}
        actions={tab === "zones" ? <Button onClick={() => window.print()}>{t("Print QR codes")}</Button> : undefined}
      />

      <div role="tablist" aria-label={t("Setup sections")} className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-[#DCE5DF]">
        {TABS.map((tb) => (
          <button key={tb.id} role="tab" aria-selected={tab === tb.id} onClick={() => setTab(tb.id)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === tb.id ? "border-[#215A4B] font-medium text-[#215A4B]" : "border-transparent text-[#596961]"}`}>
            {t(tb.label)}
          </button>
        ))}
      </div>

      {tab === "zones" && (zones.loading ? <PageState kind="loading" /> : zones.error ? <PageState kind="error" message={zones.error} /> :
        zones.data.length === 0 ? <PageState kind="empty" message={t("No zones yet. Run the seed script (M3).")} /> : (
          <div className="qr-sheet grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...zones.data].sort(byId).map((z) => {
              const value = z.qrValue ?? `baas:${PROJECT_ID}:${z.id}`;
              return (
                <Card key={z.id} className="qr-card flex flex-col items-center text-center">
                  <QRCodeSVG value={value} size={168} level="M" marginSize={2} title={`QR code for ${z.name}`} />
                  <p className="mt-3 font-semibold">{z.name}</p>
                  <p className="text-xs text-[#596961]">{z.id} · {value}</p>
                  <p className="mt-1 text-xs text-[#596961]">{t("Supervisor: scan, then record the walk.")}</p>
                </Card>
              );
            })}
          </div>
        ))}

      {tab === "workers" && (workers.loading ? <PageState kind="loading" /> : workers.error ? <PageState kind="error" message={workers.error} /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-[#F6F8F7]"><tr>
              <th className={th}>{t("ID")}</th><th className={th}>{t("Name")}</th><th className={th}>{t("Also called")}</th>
              <th className={th}>{t("Trade")}</th><th className={`${th} text-right`}>{t("Daily rate")}</th><th className={th}>{t("Phone")}</th><th className={th}>{t("Status")}</th>
            </tr></thead>
            <tbody>
              {[...workers.data].sort(byId).map((w) => (
                <tr key={w.id}>
                  <td className={td}>{w.id}</td><td className={`${td} font-medium`}>{w.name}</td>
                  <td className={td}>{w.aliases?.join(", ") || "—"}</td><td className={`${td} capitalize`}>{w.trade}</td>
                  <td className={`${td} text-right`}>{lkr(w.dailyRate ?? 0)}</td><td className={td}>{w.phone}</td>
                  <td className={td}>{w.active === false ? <Pill tone="neutral">{t("Inactive")}</Pill> : <Pill tone="success">{t("Active")}</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs text-[#596961]">{t("Names and aliases help the AI match what the supervisor says to the right worker.")}</p>
        </Card>
      ))}

      {tab === "equipment" && (equipment.loading ? <PageState kind="loading" /> : equipment.error ? <PageState kind="error" message={equipment.error} /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-[#F6F8F7]"><tr>
              <th className={th}>{t("ID")}</th><th className={th}>{t("Name")}</th><th className={th}>{t("Ownership")}</th>
              <th className={`${th} text-right`}>{t("Daily rent")}</th><th className={th}>{t("Last used")}</th>
            </tr></thead>
            <tbody>
              {[...equipment.data].sort(byId).map((e) => {
                const idle = e.lastUsedDate ? daysBetween(e.lastUsedDate, now) : null;
                return (
                  <tr key={e.id}>
                    <td className={td}>{e.id}</td><td className={`${td} font-medium`}>{e.name}</td>
                    <td className={td}><Pill tone={e.ownership === "rented" ? "processing" : "neutral"}>{e.ownership}</Pill></td>
                    <td className={`${td} text-right`}>{e.ownership === "rented" ? lkr(e.dailyRate ?? 0) : "—"}</td>
                    <td className={td}>
                      {e.lastUsedDate ?? "—"}
                      {e.ownership === "rented" && idle !== null && idle >= 3 && <span className="ml-2"><Pill tone="review">idle {idle} days</Pill></span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      ))}

      {tab === "milestones" && (
        <Card className="overflow-x-auto p-0">
          {(project?.milestones ?? []).length === 0 ? (
            <div className="p-4 text-sm text-[#596961]">
              <p className="font-medium text-[#18241F]">{t("No milestones yet")}</p>
              <p className="mt-1">{t("Milestones are the owner's targets. For the demo, add them in Firebase: Firestore,")} <code>projects/{PROJECT_ID}</code>{t(", field")} <code>{t("milestones")}</code> {t("(array of maps with")} <code>{t("name")}</code>, <code>{t("zoneId")}</code>, <code>{t("due")}</code> {t("as YYYY-MM-DD, and")} <code>{t("doneAt")}</code> {t("when finished).")}</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-[#F6F8F7]"><tr><th className={th}>{t("Milestone")}</th><th className={th}>{t("Zone")}</th><th className={th}>{t("Due")}</th><th className={th}>{t("Done")}</th></tr></thead>
              <tbody>
                {[...(project?.milestones ?? [])].sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "")).map((m) => (
                  <tr key={m.id ?? m.name}><td className={`${td} font-medium`}>{m.name}</td><td className={td}>{m.zoneId ?? "Whole site"}</td>
                    <td className={td}>{m.due ?? "—"}</td><td className={td}>{m.doneAt ? <Pill tone="success">{m.doneAt}</Pill> : "—"}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === "members" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["admin", "engineer", "supervisor", "owner"] as const).map((r) => {
            const people = Object.entries(project?.members ?? {}).filter(([, role]) => role === r);
            return (
              <Card key={r}>
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-semibold capitalize">{t(r[0].toUpperCase() + r.slice(1))}</p>
                  <span className="text-xs text-[#596961]">{t("People")}: {people.length}</span>
                </div>
                <p className="mb-3 text-xs text-[#596961]">{t(ROLE_HINT[r])}</p>
                {people.length === 0 ? <p className="text-sm text-[#596961]">{t("Nobody yet.")}</p> : (
                  <ul className="grid gap-2">
                    {people.map(([user]) => {
                      const me = user === auth.currentUser?.uid || user === auth.currentUser?.email;
                      return (
                        <li key={user} className="flex items-center gap-2 rounded-lg bg-[#F6F8F7] px-2.5 py-2">
                          <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-[#215A4B] text-xs font-semibold uppercase text-white">{r[0]}</span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm">{me ? `You (${auth.currentUser?.email ?? "this account"})` : user.includes("@") ? user : `Member ${user.slice(0, 6)}`}</span>
                            {!user.includes("@") && <span className="block truncate font-mono text-[11px] text-[#596961]" title={user}>ID {user.slice(0, 10)}…</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
          <p className="text-xs text-[#596961] sm:col-span-2 lg:col-span-4">{t("Firebase stores members by user ID only. Names come from Authentication; for the demo the admin manages members in Firebase.")}</p>
        </div>
      )}
    </section>
  );
}
