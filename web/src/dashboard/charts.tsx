// S4 (M4): small SVG charts (no library). Rules from the dataviz skill: one axis, 2px lines, >=8px markers,
// recessive grid, legend for 2+ series plus direct end labels, hover tooltip, table view for every chart.
import { t } from "../shared/i18n";
import { useMemo, useRef, useState, type ReactNode } from "react";

export const SERIES = { done: "#2F8F6F", open: "#D07A2A" }; // validated pair (CVD + normal vision)
const INK = "#18241F", MUTED = "#596961", GRID = "#E7ECE9";
const W = 640, PAD = { l: 34, r: 74, t: 12, b: 26 };

/** Axis top that splits into two whole-number halves (0, half, max), so gridline labels are exact. */
function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  let m = Math.ceil(v / step) * step;
  while (m % 2 !== 0) m += step >= 10 ? step / 5 : 1;
  return m;
}
const short = (iso: string) => iso.slice(5); // MM-DD

interface Series { name: string; color: string; values: number[] }

function Frame({ title, caption, legend, children, table }: { title: string; caption?: string; legend?: ReactNode; children: ReactNode; table: ReactNode }) {
  return (
    <figure className="viz rounded-xl border border-[#DCE5DF] bg-white p-4">
      <figcaption className="mb-2">
        <span className="block font-semibold text-[#18241F]">{title}</span>
        {caption && <span className="block text-xs text-[#596961]">{caption}</span>}
      </figcaption>
      {legend}
      {children}
      <details className="no-print mt-2 text-xs text-[#596961]">
        <summary className="cursor-pointer select-none">{t("Show as table")}</summary>
        <div className="mt-2 overflow-x-auto">{table}</div>
      </details>
    </figure>
  );
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mb-1 flex flex-wrap gap-4 text-xs text-[#596961]" aria-label={t("Legend")}>
      {series.map((s) => (
        <li key={s.name} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color, height: 2 }} />{s.name}</li>
      ))}
    </ul>
  );
}

function DataTable({ labels, series }: { labels: string[]; series: Series[] }) {
  return (
    <table className="min-w-full text-left">
      <thead><tr><th className="pr-4 font-medium">{t("Date")}</th>{series.map((s) => <th key={s.name} className="pr-4 font-medium">{s.name}</th>)}</tr></thead>
      <tbody>{labels.map((l, i) => <tr key={l}><td className="pr-4">{l}</td>{series.map((s) => <td key={s.name} className="pr-4">{s.values[i]}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Lines over dates, same unit for every series. */
export function LineChart({ title, caption, labels, series, height = 200 }: { title: string; caption?: string; labels: string[]; series: Series[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const iw = W - PAD.l - PAD.r, ih = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (labels.length <= 1 ? iw / 2 : (i * iw) / (labels.length - 1));
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || labels.length === 0) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.l) / iw) * (labels.length - 1));
    setHover(Math.max(0, Math.min(labels.length - 1, i)));
  }

  const last = labels.length - 1;
  return (
    <Frame title={title} caption={caption} legend={<Legend series={series} />} table={<DataTable labels={labels} series={series} />}>
      <div className="relative">
        <svg ref={svg} viewBox={`0 0 ${W} ${height}`} className="block w-full" role="img"
          aria-label={`${title}. ${series.map((s) => `${s.name}: ${s.values[last] ?? 0} on ${labels[last] ?? ""}`).join("; ")}`}
          onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(tick)} y2={y(tick)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 6} y={y(tick) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{Math.round(tick)}</text>
            </g>
          ))}
          {labels.length > 0 && [0, Math.floor(last / 2), last].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={MUTED}>{short(labels[i])}</text>
          ))}
          {series.map((s) => (
            <g key={s.name}>
              <polyline fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} className="viz-draw" />
              {labels.length > 0 && <>
                <circle cx={x(last)} cy={y(s.values[last])} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />
                <text x={x(last) + 8} y={y(s.values[last]) + 4} fontSize={11} fill={INK}>{s.name} {s.values[last]}</text>
              </>}
            </g>
          ))}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} stroke={MUTED} strokeWidth={1} strokeDasharray="3 3" />
              {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="viz-tip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
            <strong>{labels[hover]}</strong>
            {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {s.values[hover]}</span>)}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Bars over dates, one series. */
export function BarChart({ title, caption, labels, values, name, color = SERIES.done, height = 180 }: { title: string; caption?: string; labels: string[]; values: number[]; name: string; color?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...values));
  const iw = W - PAD.l - 12, ih = height - PAD.t - PAD.b;
  const bw = labels.length ? Math.min(36, iw / labels.length - 2) : 0;
  const x = (i: number) => PAD.l + (iw / Math.max(1, labels.length)) * (i + 0.5) - bw / 2;
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const series = useMemo(() => [{ name, color, values }], [name, color, values]);
  return (
    <Frame title={title} caption={caption} table={<DataTable labels={labels} series={series} />}>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${height}`} className="block w-full" role="img" aria-label={`${title}. ${labels.map((l, i) => `${l}: ${values[i]}`).join(", ")}`}>
          {[0, max / 2, max].map((tick) => (
            <g key={tick}>
              <line x1={PAD.l} x2={W - 12} y1={y(tick)} y2={y(tick)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 6} y={y(tick) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{Math.round(tick)}</text>
            </g>
          ))}
          {values.map((v, i) => {
            const h = Math.max(0, PAD.t + ih - y(v)), r = Math.min(4, h, bw / 2);
            const x0 = x(i), y0 = PAD.t + ih;
            const d = h === 0 ? "" : `M${x0},${y0} V${y0 - h + r} Q${x0},${y0 - h} ${x0 + r},${y0 - h} H${x0 + bw - r} Q${x0 + bw},${y0 - h} ${x0 + bw},${y0 - h + r} V${y0} Z`;
            return (
              <g key={labels[i]} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
                <rect x={x0 - 4} y={PAD.t} width={bw + 8} height={ih} fill="transparent" />
                {d && <path d={d} fill={color} opacity={hover === null || hover === i ? 1 : 0.55} className="viz-bar" style={{ ["--i" as string]: i }} />}
              </g>
            );
          })}
          {labels.map((l, i) => (labels.length <= 8 || i === 0 || i === labels.length - 1) && (
            <text key={l} x={x(i) + bw / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={MUTED}>{short(l)}</text>
          ))}
        </svg>
        {hover !== null && (
          <div className="viz-tip" style={{ left: `${((x(hover) + bw / 2) / W) * 100}%` }} role="status">
            <strong>{labels[hover]}</strong><span><i style={{ background: color }} />{name}: {values[hover]}</span>
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Horizontal bars, optionally stacked (same unit). 2px surface gap between segments, total labelled at the end. */
export function HBarChart({ title, caption, rows, series, format = String, empty }: {
  title: string; caption?: string; rows: { label: string; values: number[] }[];
  series: { name: string; color: string }[]; format?: (n: number) => string; empty?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  const tableSeries = series.map((s, i) => ({ ...s, values: rows.map((r) => r.values[i]) }));
  return (
    <Frame title={title} caption={caption} legend={<Legend series={tableSeries} />}
      table={<DataTable labels={rows.map((r) => r.label)} series={tableSeries} />}>
      {rows.length === 0 ? <p className="py-6 text-sm text-[#596961]">{empty ?? t("Nothing to show yet.")}</p> : (
        <ul className="grid gap-2.5" role="list">
          {rows.map((r, i) => {
            const total = r.values.reduce((a, b) => a + b, 0);
            return (
              <li key={r.label} className="hbar-row" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                aria-label={`${r.label}: ${series.map((s, k) => `${s.name} ${format(r.values[k])}`).join(", ")}`}>
                <span className="hbar-label" title={r.label}>{r.label}</span>
                <span className="hbar-track">
                  <span className="hbar-fill" style={{ width: `${(total / max) * 100}%`, ["--i" as string]: i }}>
                    {r.values.map((v, k) => v > 0 && (
                      <span key={k} className="hbar-seg" style={{ flexGrow: v, background: series[k].color }} />
                    ))}
                  </span>
                  <span className="hbar-value">{format(total)}</span>
                </span>
                {hover === i && series.length > 1 && (
                  <span className="viz-tip hbar-tip" role="status">
                    <strong>{r.label}</strong>
                    {series.map((s, k) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {format(r.values[k])}</span>)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Frame>
  );
}

export type PlanState = "done" | "late" | "due_soon" | "on_track";
const PLAN_COLOR: Record<PlanState, string> = { done: "#2F8F6F", late: "#A33139", due_soon: "#D07A2A", on_track: "#335977" };
const PLAN_LABEL: Record<PlanState, string> = { done: "Done", late: "Late", due_soon: "Due soon", on_track: "On track" };

/** Milestones on a date line with a "today" marker: what is behind, what is next. */
export function PlanTimeline({ items, today }: { items: { name: string; due: string; state: PlanState; doneAt?: string | null }[]; today: string }) {
  const ms = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
  const all = [...items.map((m) => ms(m.due)), ms(today)];
  const pad = 4 * 86400000;
  const min = Math.min(...all) - pad, max = Math.max(...all) + pad;
  const pos = (iso: string) => ((ms(iso) - min) / (max - min)) * 100;
  const fmt = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-LK", { day: "numeric", month: "short" });
  return (
    <div className="plan" role="list" aria-label={t("Milestone timeline")}>
      <div className="plan-axis" aria-hidden="true">
        <span className="plan-today-label" style={{ left: `${pos(today)}%` }}>{t("Today")}, {fmt(today)}</span>
      </div>
      <div className="plan-body">
        <span className="plan-today" style={{ left: `calc(38% + ${pos(today) * 0.62}%)` }} />
        {items.map((m, i) => (
          <div key={m.name} className="plan-row" role="listitem" style={{ ["--i" as string]: i }}>
            <span className="plan-name" title={m.name}>{m.name}</span>
            <span className="plan-track">
              <span className="plan-line" style={{ left: `${Math.min(pos(today), pos(m.due))}%`, width: `${Math.abs(pos(today) - pos(m.due))}%`, background: m.state === "late" ? PLAN_COLOR.late : "#DCE5DF" }} />
              <span className={`plan-dot state-${m.state}`} style={{ left: `${pos(m.due)}%`, background: PLAN_COLOR[m.state] }}
                title={`${m.name}: ${t(PLAN_LABEL[m.state])}, ${t("Due")} ${m.due}${m.doneAt ? `, done ${m.doneAt}` : ""}`} />
              <span className={`plan-date ${pos(m.due) > 70 ? "is-end" : pos(m.due) < 18 ? "is-start" : ""}`} style={{ left: `${pos(m.due)}%` }}>{fmt(m.due)}, {t(PLAN_LABEL[m.state]).toLowerCase()}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
