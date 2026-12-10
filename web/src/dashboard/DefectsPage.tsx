// S4 (M4): defect list (official records written by S3). Open first, newest first.
import { t } from "../shared/i18n";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc } from "../shared/types";
import { useLiveQuery } from "./live";
import type { ZoneDoc } from "./types";
import { Card, PageHeader, PageState, Pill } from "./ui";

type Defect = DefectDoc & { openedAt?: string; fixedAt?: string | null };
type Filter = "open" | "fixed" | "all";

export default function DefectsPage() {
  const [filter, setFilter] = useState<Filter>("open");
  const defects = useLiveQuery<Defect>(() => collection(db, "projects", PROJECT_ID, "defects"), []);
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);
  const zoneName = (id: string) => zones.data.find((z) => z.id === id)?.name ?? id;

  const counts = { open: 0, fixed: 0, all: defects.data.length };
  defects.data.forEach((d) => { counts[d.status] += 1; });

  const shown = useMemo(() => defects.data
    .filter((d) => filter === "all" || d.status === filter)
    .sort((a, b) => (a.status === b.status ? (b.openedAt ?? "").localeCompare(a.openedAt ?? "") : a.status === "open" ? -1 : 1)),
  [defects.data, filter]);

  return (
    <section>
      <PageHeader title={t("Defects")} subtitle={t("Opened and closed only after a supervisor confirms them.")} />

      <div role="tablist" aria-label={t("Filter defects")} className="mb-4 flex gap-2">
        {(["open", "fixed", "all"] as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`rounded-lg border px-3 py-1.5 text-sm capitalize ${filter === f ? "border-[#215A4B] bg-[#E2F0E9] text-[#215A4B]" : "border-[#DCE5DF] bg-white text-[#596961]"}`}>
            {t(f === "open" ? "Open" : f === "fixed" ? "Fixed" : "All")} ({counts[f]})
          </button>
        ))}
      </div>

      {defects.loading ? <PageState kind="loading" /> : defects.error ? <PageState kind="error" message={defects.error} /> :
        shown.length === 0 ? <PageState kind="empty" message={filter === "open" ? t("No open defects right now.") : t("No defects here.")} /> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {shown.map((d) => (
              <li key={d.id}>
                <Link to={`/dashboard/defects/${d.id}`} className="block h-full">
                  <Card className="h-full hover:border-[#215A4B]">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#596961]">{d.id} · {zoneName(d.zoneId)}</span>
                      <Pill tone={d.status === "open" ? "review" : "success"}>{d.status === "open" ? t("Open") : t("Fixed")}</Pill>
                    </div>
                    <p className="font-medium">{d.description}</p>
                    <p className="mt-2 text-xs text-[#596961]">
                      {t("Opened")} {d.openedAt ?? "—"}{d.fixedAt ? ` · ${t("Fixed")} ${d.fixedAt}` : ""} · {t("Photos")}: {d.photos?.filter((ph) => ph.framePath).length ?? 0}
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
