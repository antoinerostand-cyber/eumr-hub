/*
 * Year Gantt (server-rendered SVG): one row per question, one bar per step inside the year, coloured by the status the
 * step leads to. A red outline marks a step that ends after the question's resolve-by date; the text of each bar repeats
 * the action, so colour is never the only cue. Hovering a bar gives its dates.
 */
import type { Term } from "@/lib/monthly";
import type { YearPlan, PlanStep } from "@/lib/yearPlan";

const INK = "#191919", INK2 = "#5b6470", GRID = "#e7e7e7", LATE = "#dc3c3d";
const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
const fmt = (s: string) => new Date(day(s)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const SHORT: Record<string, string> = {
  find_solution: "Find solution", demonstrate: "Demonstrate", accept: "Acceptance",
  to_confirm: "Pilot/test (?)", pilot_test: "Pilot/test", commission_act: "Commission act", commission_guidance: "Guidance",
  authority_decision: "Authority decision", standard: "Standard", other: "Validation",
};
const short = (s: PlanStep) => (s.kind === "validate" ? SHORT[s.route] ?? SHORT.other : SHORT[s.kind]);

export function YearGantt({ y, t }: { y: YearPlan; t: { stages: Term[] } }) {
  if (!y.gantt.length) return <p className="unknown">No step falls in {y.year}.</p>;
  const fill = (c: string) => t.stages.find((s) => s.code === c)?.fill ?? "#ccc";
  const text = (c: string) => t.stages.find((s) => s.code === c)?.text ?? INK;
  const W = 1160, L = 400, R = W - 12, H = 22, GAP = 8, TOP = 40;
  const x0 = day(`${y.year}-01-01`), x1 = day(`${y.year + 1}-01-01`);
  const X = (s: string) => L + ((Math.min(Math.max(day(s), x0), x1) - x0) / (x1 - x0)) * (R - L);
  const months = Array.from({ length: 12 }, (_, i) => `${y.year}-${String(i + 1).padStart(2, "0")}-01`);
  const HEAD = 24;
  // one header line per issue, then its questions
  let cy = TOP;
  const placed: ({ kind: "issue"; parent: string; title: string; top: number } | { kind: "q"; g: YearPlan["gantt"][number]; top: number })[] = [];
  for (const g of y.gantt) {
    const last = [...placed].reverse().find((p) => p.kind === "q") as { g: YearPlan["gantt"][number] } | undefined;
    if (!last || last.g.parent !== g.parent) { placed.push({ kind: "issue", parent: g.parent, title: g.parentTitle, top: cy }); cy += HEAD; }
    placed.push({ kind: "q", g, top: cy }); cy += H + GAP;
  }
  const height = cy + 16;
  return (
    <figure className="chart" aria-label={`Year plan ${y.year}`}>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label={`Steps of ${y.gantt.length} questions in ${y.year}, by month, grouped by issue`}>
        <defs>
          <pattern id="yg-late" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke={LATE} strokeWidth="1.5" opacity="0.35" /></pattern>
        </defs>
        {[1, 2, 3, 4].map((q) => {
          const xs = X(months[(q - 1) * 3]), xe = q === 4 ? R : X(months[q * 3]);
          return <g key={q}>
            {q % 2 === 0 && <rect x={xs} y={TOP - 30} width={xe - xs} height={height - TOP + 26} fill="#f6f7f9" />}
            <text x={(xs + xe) / 2} y={14} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>Q{q} {y.year}</text>
          </g>;
        })}
        {months.map((m) => (
          <g key={m}>
            <line x1={X(m)} x2={X(m)} y1={TOP - 12} y2={height - 8} stroke={GRID} />
            <text x={X(m) + 4} y={TOP - 4} fontSize="10" fill={INK2}>{new Date(day(m)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</text>
          </g>
        ))}
        {placed.map((p) => {
          if (p.kind === "issue") return <text key={`i${p.parent}`} x="6" y={p.top + 16} fontSize="12.5" fontWeight="700" fill={INK}>{p.parent} · {p.title}</text>;
          const { g, top } = p;
          const rb = g.needBy >= `${y.year}-01-01` && g.needBy < `${y.year + 1}-01-01` ? X(g.needBy) : null;
          return (
            <g key={g.code}>
              <a href={`/questions/${g.code}?month=${y.period}`}>
                <text x="16" y={top + 15} fontSize="12" fill={INK}><tspan fontWeight="700">{g.code}</tspan> {g.title.length > 56 ? `${g.title.slice(0, 55)}…` : g.title}<title>{`${g.code} ${g.title}`}</title></text>
              </a>
              {g.steps.map((s) => {
                const xs = X(s.start), xe = X(s.end), w = Math.max(2, xe - xs - 2);
                return (
                  <g key={s.from}>
                    <title>{`${g.code} — ${s.label}: ${fmt(s.start)} → ${fmt(s.end)}. Resolve by ${fmt(s.needBy)} (${s.article}, due ${fmt(s.deadline)}).${s.late ? " Ends after the resolve-by date." : ""}${s.missingPilot ? " No pilot linked." : ""}`}</title>
                    <rect x={xs + 1} y={top} width={w} height={H} rx="4" fill={fill(s.to)} stroke={s.late ? LATE : "none"} strokeWidth="2" />
                    {s.late && <rect x={xs + 1} y={top} width={w} height={H} rx="4" fill="url(#yg-late)" />}
                    {w > 40 && <text x={xs + 7} y={top + 15} fontSize="11" fill={text(s.to)}>{short(s)}{s.missingPilot ? " · no pilot" : ""}{s.late ? " !" : ""}</text>}
                  </g>
                );
              })}
              {rb !== null && <line x1={rb} x2={rb} y1={top - 3} y2={top + H + 3} stroke={INK} strokeWidth="2" strokeDasharray="3 2" />}
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        {t.stages.filter((s) => s.code !== "open" && s.code !== "X").map((s) => (
          <span key={s.code} className="lg-item"><svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="0.5" y="0.5" width="13" height="13" rx="2" fill={s.fill} /></svg> step leading to {s.label}</span>
        ))}
        <span className="lg-item"><svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="2" fill="#fff" stroke={LATE} strokeWidth="2" /></svg> ends after the resolve-by date (!)</span>
        <span className="lg-item">┆ resolve by (deadline − 6 months)</span>
      </div>
    </figure>
  );
}
