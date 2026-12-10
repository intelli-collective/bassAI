// S4 (M4): evidence frame from Storage with a labelled fallback (frames may be missing or not allowed for the role).
import { t } from "../shared/i18n";
import { useEffect, useState } from "react";
import { getDownloadURL, ref } from "firebase/storage";
import { storage } from "../shared/firebase";

export default function EvidencePhoto({ path, label, allowed = true }: { path: string | null | undefined; label: string; allowed?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUrl(null);
    setFailed(false);
    if (!path || !allowed) return;
    let live = true;
    getDownloadURL(ref(storage, path)).then((u) => live && setUrl(u)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [path, allowed]);

  const reason = !allowed ? "Evidence photos are for engineers and supervisors." :
    !path ? t("No photo for this item.") : failed ? t("Photo unavailable.") : t("Loading photo…");

  return (
    <figure className="overflow-hidden rounded-xl border border-[#DCE5DF] bg-[#F6F8F7]">
      {url ? <img src={url} alt={label} className="aspect-video w-full object-cover" /> : (
        <div className="flex aspect-video items-center justify-center p-4 text-center text-sm text-[#596961]">{reason}</div>
      )}
      <figcaption className="border-t border-[#DCE5DF] bg-white px-3 py-2 text-xs text-[#596961]">{label}</figcaption>
    </figure>
  );
}
