/* Exploratory actor-family views (server-rendered SVG/HTML). Families come from a provisional keyword grouping. */
import type { ChartData } from "@/lib/charts";
import { FAMILIES, type ActorRow, type FamilyId } from "@/lib/actors";
import type { VocabMap } from "@/lib/vocab";
import { PLAIN, RAMP, READINESS_ORDER } from "./charts";

const ROLES = ["problem_owner", "solution_provider", "operational_user", "independent_evaluator", "decision_authority"] as const;
const ROLE_LABEL: Record<string, string> = {
  problem_owner: "Problem owner", solution_provider: "Solution provider", operational_user: "Operational user",
  independent_evaluator: "Independent evaluator", decision_authority: "Decision authority",
};
const INK = "#191919", INK2 = "#666666";
const fams = FAMILIES.filter((f) => f.id !== "other");

/** issues where a family appears, optionally in a given role */
function issuesOf(rows: ActorRow[], f: FamilyId, role?: string) {
  return new Set(rows.filter((r) => r.family === f && (!role || r.role === role)).map((r) => r.issue));
}

/** A. Family × role: in how many issues does each family play each role? */
export function RoleMatrix({ rows }: { rows: ActorRow[] }) {
  const max = Math.max(1, ...fams.flatMap((f) => ROLES.map((r) => issuesOf(rows, f.id, r).size)));
  const blue = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#1b64be"];
  const shade = (n: number) => (n ? blue[Math.min(4, Math.floor((n / max) * 4.999))] : "transparent");
  return (
    <figure className="chart">
      <div className="table-wrap"><table className="coverage">
        <thead><tr><th>Actor family</th>{ROLES.map((r) => <th key={r} className="num">{ROLE_LABEL[r]}</th>)}</tr></thead>
        <tbody>{fams.map((f) => (
          <tr key={f.id}><th scope="row">{f.label}</th>
            {ROLES.map((r) => { const n = issuesOf(rows, f.id, r).size; return <td key={r} className="num" style={{ background: shade(n), color: n / max > 0.6 ? "#fff" : INK }} title={`${f.label} as ${ROLE_LABEL[r]}: ${n} of 22 issues`}>{n || <span className="gap">·</span>}</td>; })}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Number of issues (out of 22) in which the family is named for each role in the workbook’s role map. Suggested roles, not confirmed participation.</p>
    </figure>
  );
}

/** B. For each family: the readiness of the sub-questions of the issues it is involved in (any role). */
export function FamilyReadiness({ d, rows }: { d: ChartData; v: VocabMap; rows: ActorRow[] }) {
  const data = fams.map((f) => {
    const iss = issuesOf(rows, f.id);
    const subs = d.subs.filter((s) => iss.has(s.parent));
    return { ...f, counts: READINESS_ORDER.map((r) => subs.filter((s) => s.readiness === r).length), total: subs.length };
  });
  const max = Math.max(1, ...data.map((x) => x.total));
  const W = 760, labelW = 240, barH = 26, gap = 14, plotW = W - labelW - 50;
  const H = data.length * (barH + gap) + 4;
  return (
    <figure className="chart">
      <div className="chart-legend" aria-hidden="true">{READINESS_ORDER.map((s) => <span key={s}><span className="swatch" style={{ background: RAMP[s].fill }} /> {PLAIN[s]}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sub-question readiness by actor family">
        {data.map((x, k) => {
          const y = k * (barH + gap) + 2;
          let acc = 0;
          return (
            <g key={x.id}>
              <text x={labelW - 10} y={y + barH / 2 + 4} fontSize="12.5" fill={INK} textAnchor="end">{x.label}</text>
              {x.counts.map((n, i) => {
                if (!n) return null;
                const s = READINESS_ORDER[i];
                const x0 = labelW + (acc / max) * plotW;
                const w = Math.max(0, (n / max) * plotW - 2);
                acc += n;
                return (
                  <g key={s}><title>{`${x.label} – ${PLAIN[s]}: ${n} sub-questions`}</title>
                    <rect x={x0} y={y} width={w} height={barH} rx={3} fill={RAMP[s].fill} />
                    {w > 16 && <text x={x0 + w / 2} y={y + barH / 2 + 4} fontSize="11.5" fill={RAMP[s].ink} textAnchor="middle">{n}</text>}
                  </g>
                );
              })}
              <text x={labelW + (x.total / max) * plotW + 6} y={y + barH / 2 + 4} fontSize="12" fill={INK2}>{x.total}</text>
            </g>
          );
        })}
      </svg>
      <p className="small muted">Sub-questions of the issues in which the family is named (any of the five roles). One sub-question can count for several families.</p>
    </figure>
  );
}

/** C. Blocked questions: for the sub-questions with no documented route, who owns the problem, who could solve, who decides? */
export function Bottlenecks({ d, rows }: { d: ChartData; rows: ActorRow[] }) {
  const blocked = d.subs.filter((s) => s.readiness === "open");
  const red = ["#fbe3e1", "#f6bdb8", "#ee8f87", "#de5a50", "#c62d2d"];
  const cellOf = (f: FamilyId, r: string) => blocked.filter((s) => issuesOf(rows, f, r).has(s.parent));
  const max = Math.max(1, ...fams.flatMap((f) => ROLES.map((r) => cellOf(f.id, r).length)));
  const shade = (n: number) => (n ? red[Math.min(4, Math.floor((n / max) * 4.999))] : "transparent");
  return (
    <figure className="chart">
      <div className="table-wrap"><table className="coverage">
        <thead><tr><th>Actor family</th>{ROLES.map((r) => <th key={r} className="num">{ROLE_LABEL[r]}</th>)}</tr></thead>
        <tbody>{fams.map((f) => (
          <tr key={f.id}><th scope="row">{f.label}</th>
            {ROLES.map((r) => {
              const list = cellOf(f.id, r);
              return <td key={r} className="num" style={{ background: shade(list.length), color: list.length / max > 0.6 ? "#fff" : INK }}
                title={list.length ? `${f.label} as ${ROLE_LABEL[r]} on: ${list.map((s) => s.code).join(", ")}` : ""}>{list.length || <span className="gap">·</span>}</td>;
            })}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Number of the {blocked.length} sub-questions without a documented route in which each family holds each role (roles are defined per issue). Hover a cell to see the sub-questions.</p>
    </figure>
  );
}

export function actorStories(d: ChartData, rows: ActorRow[]) {
  const blocked = d.subs.filter((s) => s.readiness === "open");
  const share = (f: FamilyId, role?: string) => blocked.filter((s) => issuesOf(rows, f, role).has(s.parent)).length;
  const decide = fams.map((f) => ({ f, n: share(f.id, "decision_authority") })).sort((a, b) => b.n - a.n);
  const solve = fams.map((f) => ({ f, n: share(f.id, "solution_provider") })).sort((a, b) => b.n - a.n);
  const own = fams.map((f) => ({ f, n: share(f.id, "problem_owner") })).sort((a, b) => b.n - a.n);
  const evaluate = fams.map((f) => ({ f, n: share(f.id, "independent_evaluator") })).sort((a, b) => b.n - a.n);
  const ratio = fams.map((f) => {
    const iss = issuesOf(rows, f.id);
    const subs = d.subs.filter((s) => iss.has(s.parent));
    return { f, total: subs.length, open: subs.filter((s) => s.readiness === "open").length };
  }).filter((x) => x.total).sort((a, b) => b.open / b.total - a.open / a.total);
  const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100);
  const hi = ratio[0] ?? { open: 0, total: 0 }, lo = ratio[ratio.length - 1] ?? { open: 0, total: 0 };
  const maxAdv = Math.max(0, ...fams.map((f) => {
    const iss = issuesOf(rows, f.id);
    const subs = d.subs.filter((s) => iss.has(s.parent));
    return pct(subs.filter((s) => ["under_validation", "partially_resolved", "resolved"].includes(s.readiness)).length, subs.length);
  }));
  const topDec = fams.map((f) => ({ f, n: issuesOf(rows, f.id, "decision_authority").size })).sort((a, b) => b.n - a.n)[0];
  return {
    matrix: `Decision authority sits mainly with ${topDec.f.label} (${topDec.n} of ${d.issues.length} issues). Independent evaluation is spread across ${fams.filter((f) => issuesOf(rows, f.id, "independent_evaluator").size > 0).length} families.`,
    readiness: !ratio.length ? "No accessible sub-questions." : `Every actor family is in the same position: between ${pct(lo.open, lo.total)}% and ${pct(hi.open, hi.total)}% of the questions it is involved in have no route, and at most ${maxAdv}% are being tested or beyond. No group of actors is ahead; progress depends on all of them together.`,
    bottleneck: `Of the ${blocked.length} questions without a route: ${own[0].f.label} own the problem in ${own[0].n}; ${decide[0].f.label} decide on ${decide[0].n}; candidate solvers are mainly ${solve[0].f.label} (${solve[0].n}) and ${solve[1].f.label} (${solve[1].n}); evaluation relies on ${evaluate[0].f.label} (${evaluate[0].n}) and ${evaluate[1].f.label} (${evaluate[1].n}). These are the actors to bring to the table first.`,
  };
}
