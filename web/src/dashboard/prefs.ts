// S4 (M4): language helpers for the dashboard. The single source of truth is shared/i18n (screens + outputs).
import { setLanguage, useLanguage } from "../shared/i18n";
export type { Lang } from "../shared/i18n";

export const LANG_LABEL = { en: "English", si: "Sinhala" } as const;
export const useOutputLanguage = useLanguage;
export const setOutputLanguage = setLanguage;
