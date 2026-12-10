// S4 (M4): System status. Shows, part by part, what is live, what is still test data, and who owns it,
// so connecting each teammate's finished part is a quick check rather than guesswork. Read-only.
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, limit, query } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { api } from "../shared/api";
import { db, PROJECT_ID, storage } from "../shared/firebase";
import { t } from "../shared/i18n";
import type { CaptureDoc, ItemDoc } from "../shared/types";
import { Button, Card, PageHeader, Pill, Skeleton } from "./ui";

type Level = "live" | "test" | "waiting" | "problem";
interface Check { id: string; name: string; owner: "M1" | "M2" | "M3" | "M4" | "Team"; level: Level; detail: string }

const LEVEL: Record<Level, { label: string; tone: "success" | "review" | "neutral" | "error"; dot: string }> = {
  live: { label: "Live", tone: "success", dot: "#2F8F6F" },
  test: { label: "Test mode", tone: "review", dot: "#D07A2A" },
  waiting: { label: "Not yet", tone: "neutral", dot: "#9AA7A1" },
  problem: { label: "Problem", tone: "error", dot: "#A33139" },
};
const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

async function count(path: string): Promise<number> {
  return (await getDocs(collection(db, "projects", PROJECT_ID, path))).docs.length;
}

async function runChecks(): Promise<Check[]> {
  const out: Check[] = [];
  // Web app and API (M2 deploys; config by everyone)
  const local = /localhost|127\.0\.0\.1/.test(location.host);
  out.push({ id: "web", name: t("Web app"), owner: "M2", level: local ? "test" : "live",
    detail: local ? `${t("Running on your computer")} (${location.origin})${import.meta.env.VITE_USE_EMULATORS === "true" ? ` · ${t("Firebase emulators")}` : ""}` : `${t("Deployed at")} ${location.origin}` });
  let mock: boolean | null = null;
  try {
    const h = await api<{ mock_ai: boolean }>("GET", "/health");
    mock = Boolean(h?.data?.mock_ai);
    out.push({ id: "api", name: t("API (Cloud Run / local)"), owner: "M2", level: /localhost|127\.0\.0\.1/.test(API_URL) ? "test" : "live", detail: `${t("Reachable at")} ${API_URL}` });
  } catch {
    out.push({ id: "api", name: t("API (Cloud Run / local)"), owner: "M2", level: "problem", detail: `${t("Can't reach")} ${API_URL || "VITE_API_URL"}. ${t("Start the API, or check VITE_API_URL and CORS_ORIGINS.")}` });
  }
  out.push({ id: "ai", name: t("AI analysis (Gemini)"), owner: "M1", level: mock === null ? "waiting" : mock ? "test" : "live",
    detail: mock === null ? t("Unknown until the API answers.") : mock ? t("Test answers (MOCK_AI=true). Set MOCK_AI=false with Gemini access for real analysis.") : t("Gemini is answering for real.") });
  // Seed and rules (M3)
  try {
    const [zones, workers, equipment] = await Promise.all([count("zones"), count("workers"), count("equipment")]);
    out.push({ id: "seed", name: t("Project data and roles"), owner: "M3", level: zones && workers ? "live" : "waiting",
      detail: `${t("Zones")}: ${zones} · ${t("Workers")}: ${workers} · ${t("Equipment")}: ${equipment}` });
  } catch {
    out.push({ id: "seed", name: t("Project data and roles"), owner: "M3", level: "problem", detail: t("Firestore refused the read. Check the seed (UID map) and the security rules.") });
  }
  // Capture, frames and review (M2, M3)
  try {
    const caps = (await getDocs(collection(db, "projects", PROJECT_ID, "captures"))).docs.map((d) => ({ id: d.id, ref: d.ref, ...(d.data() as CaptureDoc) }));
    const withVideo = caps.filter((c) => c.videoPath).sort((a, b) => b.date.localeCompare(a.date));
    out.push({ id: "capture", name: t("Video capture and upload"), owner: "M2", level: withVideo.length ? "live" : caps.length ? "test" : "waiting",
      detail: withVideo.length ? `${t("Last upload")}: ${withVideo[0].date}` : caps.length ? t("Only test walks so far (no video uploaded).") : t("No walks recorded yet.") });
    const ready = caps.filter((c) => c.status === "ready").length;
    const confirmed = caps.filter((c) => c.status === "confirmed").length;
    out.push({ id: "review", name: t("Supervisor review"), owner: "M3", level: confirmed ? "live" : ready ? "test" : "waiting",
      detail: `${t("Confirmed")}: ${confirmed} · ${t("Waiting for review")}: ${ready}` });
    let framePath: string | null = null;
    for (const c of withVideo.slice(0, 3)) {
      const items = await getDocs(query(collection(c.ref, "items"), limit(20)));
      framePath = items.docs.map((d) => (d.data() as ItemDoc).framePath).find(Boolean) ?? null;
      if (framePath) break;
    }
    if (framePath) {
      try { await getDownloadURL(ref(storage, framePath)); out.push({ id: "frames", name: t("Evidence photos"), owner: "M2", level: "live", detail: t("Photos are cut from videos and can be opened.") }); }
      catch { out.push({ id: "frames", name: t("Evidence photos"), owner: "M2", level: "problem", detail: t("A photo exists but Storage refused it. Check storage rules.") }); }
    } else {
      out.push({ id: "frames", name: t("Evidence photos"), owner: "M2", level: "waiting", detail: t("No photos cut from a video yet.") });
    }
  } catch {
    out.push({ id: "capture", name: t("Video capture and upload"), owner: "M2", level: "problem", detail: t("Firestore refused the read.") });
  }
  // Outputs (M4)
  try {
    const [reports, pay] = await Promise.all([count("reports"), count("paySheets")]);
    out.push({ id: "outputs", name: t("Reports, pay and WhatsApp"), owner: "M4", level: reports || pay ? (mock ? "test" : "live") : "waiting",
      detail: `${t("Reports")}: ${reports} · ${t("Pay sheets")}: ${pay}` });
  } catch {
    out.push({ id: "outputs", name: t("Reports, pay and WhatsApp"), owner: "M4", level: "problem", detail: t("Firestore refused the read.") });
  }
  return out;
}

export default function StatusPage() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    const c = await runChecks();
    setChecks(c); setCheckedAt(new Date()); setBusy(false);
  }, []);
  useEffect(() => { void run(); }, [run]);

  const live = checks?.filter((c) => c.level === "live").length ?? 0;
  const problems = checks?.filter((c) => c.level === "problem").length ?? 0;

  return (
    <section>
      <PageHeader title={t("System status")}
        subtitle={t("What is live, what is still test data, and who owns each part. Use it when connecting each teammate's work.")}
        actions={<Button variant="secondary" onClick={run} disabled={busy}>{busy ? t("Checking…") : t("Check again")}</Button>} />
      {!checks ? <Skeleton variant="list" /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <Pill tone={problems ? "error" : live === checks.length ? "success" : "review"}>
              {problems ? `${t("Problems")}: ${problems}` : live === checks.length ? t("Everything live") : `${t("Live")}: ${live} / ${checks.length}`}
            </Pill>
            {checkedAt && <span className="text-xs text-[#596961]">{t("Checked at")} {checkedAt.toLocaleTimeString("en-LK", { timeStyle: "short" })}</span>}
          </div>
          <ul className="grid gap-2">
            {checks.map((c, i) => (
              <li key={c.id} className="status-row" style={{ ["--i" as string]: i }}>
                <Card className="flex flex-wrap items-center gap-3">
                  <span className="status-dot" style={{ background: LEVEL[c.level].dot }} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-[#596961]">{c.detail}</p>
                  </div>
                  <span className="rounded-full border border-[#DCE5DF] px-2 py-0.5 text-xs text-[#596961]" title={t("Owner of this part")}>{c.owner}</span>
                  <Pill tone={LEVEL[c.level].tone}>{t(LEVEL[c.level].label)}</Pill>
                </Card>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-[#596961]">
            {t("For the live link: build the web app with VITE_API_URL set to the Cloud Run address, and add the Hosting address to CORS_ORIGINS on the API.")}
          </p>
        </>
      )}
    </section>
  );
}
