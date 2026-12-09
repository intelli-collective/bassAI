// S4 (M4): first-run choice of output language, plus the small switch in the dashboard header.
import { t } from "../shared/i18n";
import { useEffect, useRef } from "react";
import { LANG_LABEL, useOutputLanguage, type Lang } from "./prefs";
import { inputClass } from "./ui";

const OPTIONS: { lang: Lang; hint: string }[] = [
  { lang: "en", hint: "Screens, reports, worker messages and pay slips in English." },
  { lang: "si", hint: "Screens, reports, worker messages and pay slips in Sinhala." },
];

/** Shown once, the first time someone opens the dashboard in this browser. */
export function LanguageFirstRun() {
  const [lang, setLang] = useOutputLanguage();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!lang) first.current?.focus(); }, [lang]);
  if (lang) return null;

  return (
    <div className="baas-scrim no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18241F]/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="lang-title" className="baas-dialog w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 id="lang-title" className="text-lg font-semibold text-[#18241F]">{t("Choose your language")}</h2>
        <p className="mt-1 text-sm text-[#596961]">{t("Screens, reports, worker messages and pay slips appear in this language. You can change it any time in the side bar.")}</p>
        <div className="mt-5 grid gap-3">
          {OPTIONS.map((o, i) => (
            <button key={o.lang} ref={i === 0 ? first : undefined} onClick={() => setLang(o.lang)}
              className="baas-press rounded-lg border border-[#DCE5DF] px-4 py-3 text-left hover:border-[#215A4B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#215A4B]/40">
              <span className="block font-semibold text-[#18241F]">{o.lang === "si" ? "සිංහල" : "English"}</span>
              <span className="block text-sm text-[#596961]">{t(o.hint)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Compact switch for the header. */
export function LanguageSwitch() {
  const [lang, setLang] = useOutputLanguage();
  return (
    <label className="flex items-center gap-2 text-xs text-[#596961]">
      Output language
      <select className={`${inputClass} min-h-[32px] py-0 text-xs`} value={lang ?? "en"} onChange={(e) => setLang(e.target.value as Lang)}>
        <option value="en">English</option>
        <option value="si">සිංහල</option>
      </select>
    </label>
  );
}
