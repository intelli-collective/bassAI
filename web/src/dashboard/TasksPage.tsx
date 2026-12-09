// S4 (M4): confirmed tasks from the last 7 days of walks, plus open defects, for the supervisor's day.
import { t } from "../shared/i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc, WorkerDoc } from "../shared/types";
import { useLiveQuery } from "./live";
import { loadConfirmedItems, type ConfirmedItem } from "./records";
import type { ZoneDoc } from "./types";
import { Card, PageHeader, PageState, Pill } from "./ui";

export default function TasksPage() {
  const [tasks, setTasks] = useState<{ data: ConfirmedItem[]; loading: boolean; error: string | null }>({ data: [], loading: true, error: null });
  const workers = useLiveQuery<WorkerDoc>(() => collection(db, "projects", PROJECT_ID, "workers"), []);
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);
  const defects = useLiveQuery<DefectDoc>(() => collection(db, "projects", PROJECT_ID, "defects"), []);
  const name = (id: string) => workers.data.find((w) => w.id === id)?.name ?? id;
  const zoneName = (id: string) => zones.data.find((z) => z.id === id)?.name ?? id;

  useEffect(() => {
    let live = true;
    loadConfirmedItems(["task"], 7, auth.currentUser !== null)
      .then((data) => live && setTasks({ data: data.reverse(), loading: false, error: null }))
      .catch((e: { message: string }) => live && setTasks({ data: [], loading: false, error: e.message }));
    return () => { live = false; };
  }, []);

  const open = defects.data.filter((d) => d.status === "open");

  return (
    <section>
      <PageHeader title={t("Tasks")} subtitle={t("Tasks you gave in your walks this week, and defects still open on site.")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-2 text-sm font-semibold text-[#596961]">{t("From your walks (last 7 days)")}</h2>
          {tasks.loading ? <PageState kind="loading" /> : tasks.error ? <PageState kind="error" message={tasks.error} /> :
            tasks.data.length === 0 ? <PageState kind="empty" message={t("No confirmed tasks this week. Say them in your walk, e.g. “Nimal, fix the column crack tomorrow”.")} /> : (
              <ul className="grid gap-2">
                {tasks.data.map((task, i) => {
                  const who = (task.data.worker_ids as string[] | undefined) ?? [];
                  return (
                    <li key={`${task.captureId}-${i}`}>
                      <Card>
                        <p className="font-medium">{String(task.data.description ?? "")}</p>
                        <p className="mt-1 text-xs text-[#596961]">
                          {who.length ? who.map(name).join(", ") : t("Not assigned")} · {zoneName(task.zoneId)} · {t("said on")} {task.date}
                        </p>
                        {task.data.due ? <div className="mt-2"><Pill tone="review">{t("Due")} {String(task.data.due)}</Pill></div> : null}
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
        </div>
        <div>
          <h2 className="mb-2 text-sm font-semibold text-[#596961]">Open defects ({open.length})</h2>
          {defects.loading ? <PageState kind="loading" /> : open.length === 0 ? <PageState kind="empty" message={t("No open defects.")} /> : (
            <ul className="grid gap-2">
              {open.map((d) => (
                <li key={d.id}>
                  <Link to={`/dashboard/defects/${d.id}`} className="block">
                    <Card className="hover:border-[#215A4B]">
                      <p className="font-medium">{d.description}</p>
                      <p className="mt-1 text-xs text-[#596961]">{d.id} · {zoneName(d.zoneId)}</p>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
