// S4 (M4): a supervisor's own walks and where each one is (read-only; capture and review are S2/S3 screens).
import { t } from "../shared/i18n";
import { Link } from "react-router-dom";
import { collection, query, where } from "firebase/firestore";
import { auth, db, PROJECT_ID } from "../shared/firebase";
import type { CaptureDoc, CaptureStatus } from "../shared/types";
import { today, when } from "./dates";
import { useLiveQuery } from "./live";
import type { ZoneDoc } from "./types";
import { Card, PageHeader, PageState, Pill } from "./ui";
import type { Timestamp } from "firebase/firestore";

const STATUS: Record<CaptureStatus, { label: string; tone: "success" | "processing" | "review" | "error" | "neutral"; next?: string }> = {
  uploaded: { label: "Uploaded", tone: "processing", next: "Waiting for the AI to start." },
  processing: { label: "AI is reading it", tone: "processing", next: "Usually under 2 minutes." },
  ready: { label: "Needs your review", tone: "review", next: "Check the items and confirm them." },
  confirmed: { label: "Confirmed", tone: "success" },
  failed: { label: "Failed", tone: "error", next: "Open it to retry, or record again." },
};

type Capture = CaptureDoc & { createdAt?: Timestamp };

export default function WalksPage() {
  const uid = auth.currentUser?.uid ?? "";
  const caps = useLiveQuery<Capture>(() => (uid ? query(collection(db, "projects", PROJECT_ID, "captures"), where("supervisorUid", "==", uid)) : null), [uid]);
  const zones = useLiveQuery<ZoneDoc>(() => collection(db, "projects", PROJECT_ID, "zones"), []);
  const zoneName = (id: string) => zones.data.find((z) => z.id === id)?.name ?? id;
  const sorted = [...caps.data].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  const waiting = sorted.filter((c) => c.status === "ready").length;
  const doneToday = sorted.filter((c) => c.date === today()).length;

  return (
    <section>
      <PageHeader
        title={t("My walks")}
        subtitle={waiting ? `${t("Walks waiting for your review")}: ${waiting}` : t("Everything you recorded, newest first.")}
        actions={<Link to="/capture" className="baas-press inline-flex min-h-[40px] items-center rounded-lg bg-[#215A4B] px-4 text-sm font-medium text-white hover:bg-[#1a4a3d]">{t("Record a new walk")}</Link>}
      />
      {doneToday === 0 && !caps.loading && (
        <div className="baas-pop mb-4 rounded-xl border border-dashed border-[#215A4B]/40 bg-[#E2F0E9] p-4 text-sm text-[#215A4B]">
          No walk recorded today yet. Two minutes, one zone: scan the zone QR and talk through what you see.
        </div>
      )}
      {caps.loading ? <PageState kind="loading" /> : caps.error ? <PageState kind="error" message={caps.error} /> :
        sorted.length === 0 ? <PageState kind="empty" message={t("You haven't recorded a walk yet.")} /> : (
          <ul className="grid gap-2">
            {sorted.map((c) => {
              const s = STATUS[c.status] ?? STATUS.uploaded;
              const body = (
                <Card className={`flex flex-wrap items-center justify-between gap-3 ${c.status === "ready" ? "border-l-4 border-l-[#795213]" : ""}`}>
                  <div>
                    <p className="font-medium">{zoneName(c.zoneId)}</p>
                    <p className="text-xs text-[#596961]">{c.date}{c.createdAt ? `, ${when(c.createdAt)}` : ""}</p>
                    {s.next && <p className="mt-1 text-xs text-[#596961]">{c.status === "failed" && c.error ? c.error : t(s.next)}</p>}
                  </div>
                  <Pill tone={s.tone}>{t(s.label)}</Pill>
                </Card>
              );
              return <li key={c.id}>{c.status === "ready" ? <Link to={`/review/${c.id}`} className="block">{body}</Link> : body}</li>;
            })}
          </ul>
        )}
    </section>
  );
}
