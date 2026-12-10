// S4 (M4): one defect with before/after evidence (first photo = when found, last photo = when fixed).
import { t } from "../shared/i18n";
import { Link, useParams } from "react-router-dom";
import { doc } from "firebase/firestore";
import { db, PROJECT_ID } from "../shared/firebase";
import type { DefectDoc, Role } from "../shared/types";
import EvidencePhoto from "./EvidencePhoto";
import { useLiveDoc } from "./live";
import type { ZoneDoc } from "./types";
import { Card, PageHeader, PageState, Pill } from "./ui";

type Defect = DefectDoc & { openedAt?: string; fixedAt?: string | null; assignedWorkerId?: string | null };

export default function DefectDetail({ role }: { role: Role }) {
  const { defectId = "" } = useParams();
  const defect = useLiveDoc<Defect>(() => doc(db, "projects", PROJECT_ID, "defects", defectId), [defectId]);
  const zone = useLiveDoc<ZoneDoc>(
    () => (defect.data ? doc(db, "projects", PROJECT_ID, "zones", defect.data.zoneId) : null), [defect.data?.zoneId]);

  if (defect.loading) return <PageState kind="loading" />;
  if (defect.error) return <PageState kind="error" message={defect.error} />;
  if (!defect.data) return <PageState kind="error" message={t("This defect doesn't exist.")} />;

  const d = defect.data;
  const photos = d.photos ?? [];
  // The confirmed fix adds the last photo; a seeded defect can be fixed without any "before" photo.
  const after = d.status === "fixed" && photos.length ? photos[photos.length - 1] : undefined;
  const before = photos.length > (after ? 1 : 0) ? photos[0] : undefined;
  const canSee = role !== "owner"; // C4 storage rules: capture frames are not readable by owners

  return (
    <section>
      <Link to="/dashboard/defects" className="no-print mb-3 inline-block text-sm text-[#215A4B] hover:underline">{t("All defects")}</Link>
      <PageHeader
        title={d.description}
        subtitle={<>{d.id} · {zone.data?.name ?? d.zoneId} · {t("Opened")} {d.openedAt ?? "—"}{d.fixedAt ? ` · ${t("Fixed")} ${d.fixedAt}` : ""}</>}
        actions={<Pill tone={d.status === "open" ? "review" : "success"}>{d.status === "open" ? t("Open") : t("Fixed")}</Pill>}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <EvidencePhoto path={before?.framePath} allowed={canSee} label={`${t("Before")} · ${before?.date ?? d.openedAt ?? "—"}`} />
        {d.status === "fixed" ? (
          <EvidencePhoto path={after?.framePath} allowed={canSee} label={`${t("After")} · ${after?.date ?? d.fixedAt ?? "—"}`} />
        ) : (
          <Card className="flex items-center justify-center text-center text-sm text-[#596961]">
            {t("Not fixed yet. The \"after\" photo appears when a supervisor's video shows it fixed and they confirm it.")}
          </Card>
        )}
      </div>

      {photos.length > 2 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold text-[#596961]">{t("All photos")}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {photos.map((p, i) => <EvidencePhoto key={`${p.captureId}-${i}`} path={p.framePath} allowed={canSee} label={p.date} />)}
          </div>
        </>
      )}
    </section>
  );
}
