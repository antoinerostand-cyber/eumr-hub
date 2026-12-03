/*
 * Back-planning charts (server-rendered SVG). Colour = lateness (late / critical / on track) and is always
 * repeated in text (margin in months, status, count); hovering a bar lists its questions.
 */
import Link from "next/link";
import { CRITICAL_MONTHS, MARGIN_MONTHS, timelineGroups, type BackPlanning, type PlanCategory } from "@/lib/planning";
import type { Term } from "@/lib/monthly";

export const PLAN_COLOUR: Record<PlanCategory, string> = { late: "#dc3c3d", critical: "#f18a59", on_track: "#0aac23", resolved: "#1565C0", no_deadline: "#9E9E9E" };
const INK = "#191919", INK2 = "#5b6470", GRID = "#e7e7e7", TODAY = "#1f3a5f";
const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
const fmt = (s: string) => new Date(day(s)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (period: string) => new Date(day(`${period}-01`)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
/** Deadline titles: "Importers: A; Importers: B" → "Importers: A; B", then wrapped on words. */
function wrapTitle(title: string, width: number): string[] {
  const parts = title.split("; ");
  const merged = parts.map((t, i) => { const prev = parts[i - 1]?.split(": ")[0]; return i && prev && t.startsWith(`${prev}: `) ? t.slice(prev.length + 2) : t; }).join("; ");
  const out: string[] = [];
  for (const w of merged.split(" ")) {
    if (out.length && (out[out.length - 1] + " " + w).length <= width) out[out.length - 1] += " " + w;
    else out.push(w);
  }
  return out;
}
const mo = (m: number) => `${m > 0 ? "+" : ""}${m} mo`;

export function PlanLegend() {
  const sw = (fill: string) => <svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="0.5" y="0.5" width="13" height="13" rx="2" fill={fill} /></svg>;
  return (
    <div className="chart-legend">
      <span className="lg-item">{sw(PLAN_COLOUR.late)} Late</span>
      <span className="lg-item">{sw(PLAN_COLOUR.critical)} Critical (&lt; {CRITICAL_MONTHS} months margin)</span>
      <span className="lg-item">{sw(PLAN_COLOUR.on_track)} On track</span>
      <span className="lg-item"><svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect width="14" height="14" rx="2" fill="url(#plan-hatch-legend)" /><defs><pattern id="plan-hatch-legend" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#f6c9c9" /><line x1="0" y1="0" x2="0" y2="5" stroke="#dc3c3d" strokeWidth="2.5" /></pattern></defs></svg> time already lost</span>
      <span className="lg-item">▼ deadline</span><span className="lg-item">┆ resolve by (deadline − {MARGIN_MONTHS} months)</span><span className="lg-item" style={{ color: TODAY }}>│ review month</span>
    </div>
  );
}

/** Deadline timeline: one row per deadline, one bar per status group, from the latest start date to the resolve-by date. */
export function DeadlineTimeline({ p, t }: { p: BackPlanning; t: { stages: Term[] } }) {
  const groups = timelineGroups(p);
  if (!groups.length) return <p className="unknown">No question is linked to a regulatory deadline.</p>;
  const label = (c: string) => t.stages.find((s) => s.code === c)?.label ?? c;
  const W = 1160, L = 290, LABEL_W = 250, R = W - LABEL_W, H = 20, GAP = 6;
  const starts = [p.ref, ...groups.flatMap((g) => g.bars.map((b) => b.start))].sort();
  const first = new Date(day(starts[0])); first.setUTCMonth(first.getUTCMonth() - 2, 1);
  const y0 = first.getUTCFullYear() + 1, y1 = Number(groups[groups.length - 1].date.slice(0, 4)) + 1;
  const x0 = first.getTime(), x1 = day(`${y1}-01-01`);
  const X = (s: string) => L + ((day(s) - x0) / (x1 - x0)) * (R - L);
  const today = X(p.ref);
  let y = 46;
  const rows = groups.map((g) => {
    const top = y;
    const head = wrapTitle(g.title, 36);
    const headH = 16 * head.length + 18;
    y += 4;
    const bars = g.bars.map((b) => {
      const by = y;
      y += H + GAP;
      const xs = X(b.start), xe = X(g.needBy), cut = Math.min(Math.max(today, xs), xe);
      const names = b.statuses.map(label).join(" / ");
      return (
        <g key={b.status}>
          <title>{`${b.codes.length} question(s), ${names}: ${b.codes.join(", ")}. Start by ${fmt(b.start)}, resolve by ${fmt(g.needBy)}; margin ${mo(b.margin)}.`}</title>
          {cut > xs && <rect x={xs} y={by} width={cut - xs} height={H} rx="4" fill="url(#plan-hatch)" />}
          {xe > cut && <rect x={cut} y={by} width={xe - cut} height={H} rx="4" fill={PLAN_COLOUR[b.category]} />}
          <text x={X(g.date) + 10} y={by + 14} fontSize="12" fill={INK}><tspan fontWeight="700">{mo(b.margin)}</tspan> {b.codes.length} × {names}</text>
        </g>
      );
    });
    const bottom = y;
    y = Math.max(y, top + headH) + 18;
    return (
      <g key={g.date}>
        {head.map((line, i) => <text key={i} x="6" y={top + 14 + i * 16} fontSize="13" fontWeight="700" fill={INK}>{line}</text>)}
        <text x="6" y={top + 14 + head.length * 16} fontSize="11" fill={INK2}>{g.articles} · due {fmt(g.date)}</text>
        {bars}
        <line x1={X(g.needBy)} x2={X(g.needBy)} y1={top + 2} y2={bottom - 2} stroke={INK} strokeDasharray="3 3" />
        <path d={`M${X(g.date) - 6},${top + 2} L${X(g.date) + 6},${top + 2} L${X(g.date)},${top + 11} Z`} fill={INK} />
        <line x1={X(g.date)} x2={X(g.date)} y1={top + 11} y2={bottom - 2} stroke={INK} strokeWidth="2" />
        <line x1="6" x2={W - 6} y1={y - 9} y2={y - 9} stroke="#f0f0f0" />
      </g>
    );
  });
  const years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  return (
    <figure className="chart wide" aria-label="Deadline timeline">
      <PlanLegend />
      <svg viewBox={`0 0 ${W} ${y}`} role="img" aria-label={`Back-planning by deadline, ${p.period}`}>
        <defs><pattern id="plan-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f6c9c9" /><line x1="0" y1="0" x2="0" y2="6" stroke="#dc3c3d" strokeWidth="3" /></pattern></defs>
        {years.map((yr) => <g key={yr}><line x1={X(`${yr}-01-01`)} x2={X(`${yr}-01-01`)} y1="30" y2={y - 6} stroke={GRID} /><text x={X(`${yr}-01-01`)} y="22" fontSize="11" fill={INK2} textAnchor="middle">{yr}</text></g>)}
        {rows}
        <line x1={today} x2={today} y1="30" y2={y - 6} stroke={TODAY} strokeWidth="2" />
        <text x={today + 4} y="40" fontSize="11" fontWeight="700" fill={TODAY}>{monthName(p.period)}</text>
      </svg>
    </figure>
  );
}

/** Late and critical questions: one bar per question, margin in months around zero. */
export function LateList({ p, t, link = true }: { p: BackPlanning; t: { stages: Term[] }; link?: boolean }) {
  const rows = p.rows.filter((r) => r.category === "late" || r.category === "critical");
  if (!rows.length) return <p className="small">No question is late or on the critical path in {p.period}.</p>;
  const label = (c: string) => t.stages.find((s) => s.code === c)?.label ?? c;
  const W = 1160, CODE = 6, TITLE = 62, Z = 760, RH = 22;
  const worst = Math.max(...rows.map((r) => Math.abs(r.margin ?? 0)), CRITICAL_MONTHS, 2);
  const U = 300 / (Math.ceil(worst / (worst > 8 ? 4 : 2)) * (worst > 8 ? 4 : 2));
  const step = worst > 8 ? 4 : 2;
  const ticks = Array.from({ length: Math.ceil(worst / step) + 1 }, (_, i) => -i * step);
  const h = 34 + rows.length * RH + 6;
  return (
    <figure className="chart wide" aria-label="Late and critical questions">
      <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={`Late and critical questions, ${p.period}`}>
        {ticks.map((k) => <g key={k}><line x1={Z + k * U} x2={Z + k * U} y1="26" y2={h - 4} stroke={GRID} /><text x={Z + k * U} y="20" fontSize="11" fill={INK2} textAnchor="middle">{k}</text></g>)}
        <line x1={Z} x2={Z} y1="26" y2={h - 4} stroke={INK} />
        {rows.map((r, i) => {
          const y = 32 + i * RH, m = r.margin ?? 0, w = Math.max(Math.abs(m) * U, 3), x = m < 0 ? Z - w : Z;
          const title = r.title.length > 62 ? `${r.title.slice(0, 60)}…` : r.title;
          const code = <text x={CODE} y={y + 13} fontSize="12" fontWeight="700" fill="#0b6e4f" fontFamily="ui-monospace, monospace">{r.code}</text>;
          return (
            <g key={r.code}>
              <title>{`${r.code} ${r.title}: ${label(r.status)}, deadline ${r.deadline?.date} (${r.deadline?.article}), start by ${r.latestStart}, margin ${mo(m)}`}</title>
              {link ? <Link href={`/questions/${r.code}?month=${p.period}`}>{code}</Link> : code}
              <text x={TITLE} y={y + 13} fontSize="12" fill={INK}>{title}</text>
              <rect x={x} y={y} width={w} height="16" rx="3" fill={PLAN_COLOUR[r.category]} />
              <text x={m < 0 ? x - 6 : x + w + 6} y={y + 13} fontSize="12" fontWeight="700" fill={INK} textAnchor={m < 0 ? "end" : "start"}>{mo(m)}</text>
              <text x={Z + CRITICAL_MONTHS * U + 60} y={y + 13} fontSize="11" fill={INK2}>{label(r.status)} · {r.deadline?.article} · due {r.deadline?.date}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
