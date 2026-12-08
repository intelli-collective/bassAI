// S4 (M4): small UI pieces for the dashboard and admin screens (colours from docs/design/FOUNDATIONS.md).
import { t } from "../shared/i18n";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-[#18241F]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#596961]">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-[#DCE5DF] bg-white p-4 ${className}`}>{children}</div>;
}

type Tone = "success" | "processing" | "review" | "error" | "neutral";
const TONES: Record<Tone, string> = {
  success: "bg-[#E2F0E9] text-[#215A4B]",
  processing: "bg-[#E6EEF6] text-[#335977]",
  review: "bg-[#FFF0D1] text-[#795213]",
  error: "bg-[#F7E6E8] text-[#A33139]",
  neutral: "bg-[#F6F8F7] text-[#596961] border border-[#DCE5DF]",
};

/** Text + colour together, never colour alone. */
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function Button({ children, onClick, disabled, variant = "primary", type = "button" }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "secondary"; type?: "button" | "submit";
}) {
  const base = "baas-press inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#215A4B]/40";
  const look = variant === "primary"
    ? "bg-[#215A4B] text-white hover:bg-[#1a4a3d]"
    : "border border-[#DCE5DF] bg-white text-[#18241F] hover:bg-[#F6F8F7]";
  return <button type={type} className={`${base} ${look}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-[#596961]">
      <span>{label}</span>
      {children}
    </label>
  );
}

export const inputClass = "min-h-[40px] rounded-lg border border-[#DCE5DF] bg-white px-3 text-sm text-[#18241F] focus:border-[#215A4B] focus:outline-none";

/** Loading, empty, error and access-denied states. */
export function PageState({ kind, message }: { kind: "loading" | "empty" | "error"; message?: string }) {
  const text = message ?? (kind === "loading" ? t("Loading…") : kind === "empty" ? t("Nothing here yet.") : t("Something went wrong."));
  const tone = kind === "error" ? "border-[#F7E6E8] bg-[#F7E6E8] text-[#A33139]" : "border-[#DCE5DF] bg-white text-[#596961]";
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border p-4 text-sm ${tone}`}>{text}</div>;
}

export function Notice({ tone, children }: { tone: "success" | "error"; children: ReactNode }) {
  const look = tone === "success" ? "bg-[#E2F0E9] text-[#215A4B]" : "bg-[#F7E6E8] text-[#A33139]";
  return <div role={tone === "error" ? "alert" : "status"} className={`baas-pop no-print rounded-lg px-3 py-2 text-sm ${look}`}>{children}</div>;
}

/** Small spinner for busy buttons. */
export function Spinner() {
  return <span className="baas-spinner" aria-hidden="true" />;
}
