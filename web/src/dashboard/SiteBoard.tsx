// S4 (M4): site progress board. Each zone is drawn as a floor of its block (a simple building section),
// coloured by the latest CONFIRMED work and any open defects. No percentages are guessed: only what
// supervisors said and confirmed is shown.
import { t } from "../shared/i18n";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc, Role } from "../shared/types";
import { daysBetween, today } from "./dates";
import { useLiveQuery } from "./live";
import { loadConfirmedItems, type ConfirmedItem } from "./records";
import type { ZoneDoc } from "./types";
import { Button, PageHeader, PageState } from "./ui";

const LOOKBACK_DAYS = 30;
const STALE_DAYS = 3;
type FloorState = "completed" | "in_progress" | "started" | "no_update" | "no_record";

const STATE: Record<FloorState, { label: string; slab: string; text: string }> = {
  completed: { label: "Work completed", slab: "bg-[#215A4B]", text: "text-white" },
  in_progress: { label: "In progress", slab: "bg-[#335977]", text: "text-white" },
  started: { label: "Started", slab: "bg-[#E6EEF6]", text: "text-[#335977]" },
  no_update: { label: `No update for ${STALE_DAYS}+ days`, slab: "bg-[#ECEFED]", text: "text-[#596961]" },
  no_record: { label: "No record yet", slab: "bg-white", text: "text-[#596961]" },
};

/** "Block A, second floor" -> { block: "Block A", level: 2 }. Unknown names keep their order at level 0. */
const WORDS: Record<string, number> = { ground: 0, basement: -1, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, roof: 99 };
function parseZone(name: string): { block: string; level: number; floor: string } {
  const [head, ...rest] = name.split(",");
  const floor = rest.join(",").trim() || head.trim();
  const block = rest.length ? head.trim() : "Site";
  const lower = floor.toLowerCase();
  const word = Object.keys(WORDS).find((w) => lower.includes(w));
  const digits = lower.match(/(\d+)/);
  const nice = floor.charAt(0).toUpperCase() + floor.slice(1);
  return { block, floor: nice, level: word !== undefined ? WORDS[word] : digits ? Number(digits[1]) : 0 };
}

interface Floor {
  id: string; name: string; floor: string; level: number; state: FloorState;
  lastDate: string | null; latest: string | null; openDefects: number; workCount: number;
}

/** Animate the building only the first time per session (it's an overview opened many times a day). */
function useFirstVisit(key: string): boolean {
  const [first] = useState(() => {
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "1");
    } catch { /* storage blocked: animate */ }
    return true;
  });
  return first;
}

/** Ground floor first; gaps shrink as the building rises (non-uniform stagger, total under ~300ms). */
const riseDelay = (k: number) => Math.round(Math.min(300, 70 * k - 6 * k * k));

export default function SiteBoard({ role }: { role: Role }) {
  const animate = useFirstVisit("baas.siteBoardSeen");
  const [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState<{ data: ConfirmedItem[]; loading: boolean; error: string | null }>({ data: [], loading: true, error: null });
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);
  const defects = useLiveQuery<DefectDoc>(() => collection(db, "projects", PROJECT_ID, "defects"), []);

  useEffect(() => {
    let live = true;
    setItems((s) => ({ ...s, loading: true }));
    loadConfirmedItems(["work"], LOOKBACK_DAYS, role === "supervisor")
      .then((data) => live && setItems({ data, loading: false, error: null }))
      .catch((e: { code?: string; message: string }) => live && setItems({
        data: [], loading: false, error: e.code === "permission-denied" ? "Your role can't read site records." : e.message,
      }));
    return () => { live = false; };
  }, [refresh, role]);

  const blocks = useMemo(() => {
    const now = today();
    const byBlock = new Map<string, Floor[]>();
    for (const z of zones.data) {
      const { block, floor, level } = parseZone(z.name);
      const work = items.data.filter((i) => i.zoneId === z.id);
      const last = work[work.length - 1];
      const progress = (last?.data.progress as FloorState | undefined) ?? null;
      let state: FloorState = "no_record";
      if (last) state = daysBetween(last.date, now) > STALE_DAYS ? "no_update" : progress && progress in STATE ? progress : "in_progress";
      const f: Floor = {
        id: z.id, name: z.name, floor, level, state, workCount: work.length,
        lastDate: last?.date ?? null, latest: (last?.data.description as string | undefined) ?? null,
        openDefects: defects.data.filter((d) => d.zoneId === z.id && d.status === "open").length,
      };
      byBlock.set(block, [...(byBlock.get(block) ?? []), f]);
    }
    return [...byBlock.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([block, floors]) => ({ block, floors: floors.sort((a, b) => b.level - a.level || a.id.localeCompare(b.id)) }));
  }, [zones.data, items.data, defects.data]);

  const loading = zones.loading || items.loading || defects.loading;
  const error = zones.error || items.error || defects.error;

  return (
    <section>
      <PageHeader
        title={t("Site progress")}
        subtitle={t("Each floor shows the latest work a supervisor confirmed in the last 30 days. Hazard tape marks open defects.")}
        actions={<Button variant="secondary" onClick={() => setRefresh((n) => n + 1)}>{t("Refresh")}</Button>}
      />

      {loading ? <PageState kind="loading" message={t("Reading confirmed site records…")} /> : error ? <PageState kind="error" message={error} /> :
        blocks.length === 0 ? <PageState kind="empty" message={t("No zones set up yet. Add zones on the Project setup page.")} /> : (
          <div className="grid gap-8 lg:grid-cols-2">
            {blocks.map(({ block, floors }) => (
              <figure key={block} className={`site-section ${animate ? "site-animate" : ""}`}
                style={{ ["--roof" as string]: `${riseDelay(floors.length) + 120}ms` }} aria-label={`${block} progress by floor`}>
                <figcaption className="mb-3 flex items-baseline justify-between">
                  <span className="text-lg font-semibold">{block}</span>
                  <span className="text-xs text-[#596961]">{floors.length} zone{floors.length === 1 ? "" : "s"}</span>
                </figcaption>
                <div className="site-roof" aria-hidden="true" />
                <ol className="site-building">
                  {floors.map((f, i) => {
                    const s = STATE[f.state];
                    const fromGround = floors.length - 1 - i;
                    return (
                      <li key={f.id} className="site-floor" style={{ ["--d" as string]: `${riseDelay(fromGround)}ms` }}>
                        <span className="site-level">{f.floor}</span>
                        <Link to="/dashboard/defects" className={`site-slab ${s.slab} ${s.text} ${f.openDefects ? "has-defect" : ""}`}
                          title={`${f.name}: ${t(s.label)}`}>
                          <span className="block text-sm font-semibold">{t(s.label)}</span>
                          <span className="site-note block text-xs">
                            {f.latest ? `${f.latest} (${f.lastDate})` : t("No work confirmed here yet")}
                          </span>
                          {f.openDefects > 0 && (
                            <span className="site-tag">{f.openDefects} open defect{f.openDefects === 1 ? "" : "s"}</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ol>
                <div className="site-ground" aria-hidden="true" />
              </figure>
            ))}
          </div>
        )}

      <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#596961]" aria-label={t("Legend")}>
        {(Object.keys(STATE) as FloorState[]).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span className={`inline-block h-3 w-5 rounded-sm border border-[#DCE5DF] ${STATE[k].slab}`} />{t(STATE[k].label)}
          </li>
        ))}
        <li className="flex items-center gap-2"><span className="site-tape-swatch inline-block h-3 w-5 rounded-sm" />{t("Open defect")}</li>
      </ul>
    </section>
  );
}
