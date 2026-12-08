// Shared (add-only): app language (English / Sinhala) for screens AND outputs (reports, WhatsApp, slips).
// English text is the key; missing Sinhala entries fall back to English. Chosen on first open, stored per browser.
import { useEffect, useState } from "react";
import { SI } from "./si";

export type Lang = "en" | "si";
const KEY = "baas.outputLanguage";
const listeners = new Set<(l: Lang | null) => void>();

function read(): Lang | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "en" || v === "si" ? v : null;
  } catch {
    return null;
  }
}

let current: Lang | null = read();

/** Translate a UI string for the current language. */
export function t(en: string): string {
  return current === "si" ? SI[en] ?? en : en;
}

export function getLanguage(): Lang | null {
  return current;
}

export function setLanguage(l: Lang): void {
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* this session only */ }
  document.documentElement.lang = l === "si" ? "si" : "en";
  listeners.forEach((f) => f(l));
}

/** [language or null if never chosen, setter]. Components using it re-render on change. */
export function useLanguage(): [Lang | null, (l: Lang) => void] {
  const [lang, setLang] = useState<Lang | null>(current);
  useEffect(() => {
    listeners.add(setLang);
    return () => { listeners.delete(setLang); };
  }, []);
  return [lang, setLanguage];
}
