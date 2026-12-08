// S4 (M4): alerts list (written by S2's /alerts/run, worded by the Reporter). Read-only here.
import { t } from "../shared/i18n";
import { useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { Role } from "../shared/types";
import { runIdleCheck } from "./dashboardApi";
import { today, when } from "./dates";
import { useLiveQuery } from "./live";
import type { AlertDoc } from "./types";
import { can } from "./useProject";
import { Button, Card, Notice, PageHeader, PageState, Pill } from "./ui";

export function AlertsList({ limit }: { limit?: number }) {
  const alerts = useLiveQuery<AlertDoc>(
    () => query(collection(db, "projects", PROJECT_ID, "alerts"), where("dismissed", "==", false)), []);
  const sorted = [...alerts.data].sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)).slice(0, limit);

  if (alerts.loading) return <PageState kind="loading" />;
  if (alerts.error) return <PageState kind="error" message={alerts.error} />;
  if (sorted.length === 0) return <PageState kind="empty" message={t("No alerts. Rented equipment is being used.")} />;
  return (
    <ul className="grid gap-2">
      {sorted.map((a) => (
        <li key={a.id}>
          <Card className="flex flex-wrap items-start justify-between gap-2 border-l-4 border-l-[#795213]">
            <div>
              <Pill tone="review">{a.kind === "idle_equipment" ? t("Idle rented equipment") : t("Weather")}</Pill>
              <p className="mt-2">{a.message}</p>
            </div>
            <span className="text-xs text-[#596961]">{when(a.createdAt)}</span>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export default function AlertsPage({ role }: { role: Role }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function check() {
    setBusy(true);
    const r = await runIdleCheck(today());
    setBusy(false);
    setNotice(r.ok ? { tone: "success", text: `Check done: ${r.data.alerts.length} idle item(s).` } : { tone: "error", text: r.message });
  }

  return (
    <section>
      <PageHeader
        title={t("Alerts")}
        subtitle={t("Rented equipment unused for 3 or more days. Days and cost are counted by code.")}
        actions={can(role, "engineer") ? <Button onClick={check} disabled={busy}>{busy ? t("Checking…") : t("Check idle equipment now")}</Button> : undefined}
      />
      {notice && <div className="mb-3"><Notice tone={notice.tone}>{notice.text}</Notice></div>}
      <AlertsList />
    </section>
  );
}
