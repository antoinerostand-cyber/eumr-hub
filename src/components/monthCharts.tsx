/*
 * v04 charts (server-rendered SVG/HTML, keyboard-focusable links, printable labels).
 * Colours and labels come from the stored dictionaries (Monthly Guide / Status Key); every mark carries
 * its text label, so colour is never the only cue.
 */
import Link from "next/link";
import { FAMILIES, type ActorRow, type FamilyId } from "@/lib/actors";
import type { MonthRow, MonthView, Term } from "@/lib/monthly";

const INK = "#191919", INK2 = "#5b6470";
type Terms = { stages: Term[]; verdicts: Term[] };
const termOf = (list: Term[], code: string) => list.find((t) => t.code === code) ?? { code, label: code, fill: "#E6E9ED", text: "#34404B", definition: null };
const ROLES = ["problem_owner", "solution_provider", "operational_user", "independent_evaluator", "decision_authority"] as const;
const ROLE_LABEL: Record<string, string> = {
  problem_owner: "Problem owner", solution_provider: "Solution provider", operational_user: "Operational user",
  independent_evaluator: "Independent evaluator", decision_authority: "Decision authority",
};
/** Short labels inside bars (full labels are in the legend and the tables). */
const SHORT: Record<string, string> = { open: "Open", candidate_solutions: "Cand.", under_validation: "Valid.", partially_resolved: "Part.", resolved: "Res.", X: "N/A" };
const fams = FAMILIES.filter((f) => f.id !== "other");

export function StageLegend({ t, withX = true, carried = false }: { t: Terms; withX?: boolean; carried?: boolean }) {
  return (
    <div className="chart-legend">
      {t.stages.filter((s) => withX || s.code !== "X").map((s) => (
        <span key={s.code} className="lg-item" title={s.definition ?? ""}><svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="0.5" y="0.5" width="13" height="13" rx="2" fill={s.fill} stroke="#9aa3ad" /></svg> {s.label}</span>
      ))}
      {carried && <span className="lg-item"><svg className="swatch-svg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="0.5" y="0.5" width="13" height="13" rx="2" fill="#E6E9ED" stroke="#7a828c" strokeDasharray="3 2" /></svg> latest earlier status, not yet reviewed this month</span>}
      <span className="small muted">▲ progressed · ▼ regressed since the previous month</span>
    </div>
  );
}

function wrap(text: string, width: number, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= width) cur += " " + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].slice(0, width - 1).replace(/\s+\S*$/, "") + "…"; }
  return out;
}

function movementText(r: MonthRow, t: Terms) {
  const was = termOf(t.stages, r.prev?.readiness ?? "X").label;
  if (r.comparison === "Progressed") return `▲ progressed (was ${was})`;
  if (r.comparison === "Regressed") return `▼ regressed (was ${was})`;
  return "";
}

/** Chart 1 — EUMR implementation by sub-issue: four communities, three labelled cells per issue. */
export function ImplementationMap({ v, t, link = true }: { v: MonthView; t: Terms; link?: boolean }) {
  const W = 1000, labelW = 232, cellW = (W - labelW - 6) / 3, rowH = 66, headH = 24;
  const perLine = Math.floor((cellW - 14) / 5.4);
  const issues: { parent: string; title: string; community: string; rows: MonthRow[] }[] = [];
  for (const r of v.rows) {
    let g = issues.find((x) => x.parent === r.parent);
    if (!g) { g = { parent: r.parent, title: r.parentTitle, community: r.community, rows: [] }; issues.push(g); }
    g.rows.push(r);
  }
  const lines: ({ kind: "head"; name: string } | { kind: "issue"; g: (typeof issues)[number] })[] = [];
  let lastComm = "";
  for (const g of issues) {
    if (g.community !== lastComm) { lines.push({ kind: "head", name: g.community }); lastComm = g.community; }
    lines.push({ kind: "issue", g });
  }
  let y = 4;
  const placed = lines.map((l) => { const top = y; y += l.kind === "head" ? headH : rowH; return { l, top }; });
  const H = y + 4;
  return (
    <figure className="chart chart-map">
      <StageLegend t={t} carried={v.carriedCount > 0} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`EUMR implementation by sub-issue, ${v.period}`}>
        {placed.map(({ l, top }, k) => {
          if (l.kind === "head") return <text key={`h${k}`} x={0} y={top + 17} fontSize="13" fontWeight="700" fill={INK}>{l.name}</text>;
          const g = l.g;
          const t2 = wrap(`${g.parent} · ${g.title}`, 34, 2);
          return (
            <g key={g.parent}>
              <text x={6} y={top + (t2.length > 1 ? 21 : 29)} fontSize="11.5" fill={INK}>{t2.map((s, i) => <tspan key={i} x={6} dy={i ? 14 : 0} fontWeight={i === 0 ? 600 : 400}>{s}</tspan>)}</text>
              {g.rows.map((r, n) => {
                const st = termOf(t.stages, r.stage);
                const x = labelW + n * cellW;
                const title = wrap(`${r.code} ${r.title}`, perLine, 2);
                const flags = r.carried ? `${r.carried.period} status · not yet reviewed` : movementText(r, t);
                const tip = `${r.code} ${r.title}\n${st.label}${r.carried ? ` (status of ${r.carried.period}; not yet reviewed in ${v.period})` : ""}\nCompared with ${v.prevPeriod}: ${r.comparison}`;
                const body = (
                  <g>
                    <title>{tip}</title>
                    <rect x={x + 2} y={top + 2} width={cellW - 4} height={rowH - 4} rx={4} fill={st.fill} fillOpacity={r.carried ? 0.45 : 1} stroke={r.carried ? "#7a828c" : "none"} strokeDasharray="4 3" />
                    <text x={x + 9} y={top + 15} fontSize="10" fill={st.text}><tspan fontWeight={700}>{r.code}</tspan>{" " + title[0].slice(r.code.length).trimStart()}</text>
                    {title[1] && <text x={x + 9} y={top + 27} fontSize="10" fill={st.text}>{title[1]}</text>}
                    <text x={x + 9} y={top + 42} fontSize="10" fontWeight={700} fill={st.text}>{st.label}</text>
                    {flags && <text x={x + 9} y={top + 55} fontSize="9" fontWeight={600} fill={st.text}>{flags}</text>}
                  </g>
                );
                return link ? <a key={r.code} href={`/questions/${r.code}?month=${v.period}`} aria-label={tip.replace(/\n/g, ". ")}>{body}</a> : <g key={r.code}>{body}</g>;
              })}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Chart 2 — stages by lead community for the selected month; X shown separately, assessed denominator stated. */
export function StageByCommunity({ v, t }: { v: MonthView; t: Terms }) {
  const comms = [...new Map(v.rows.map((r) => [r.communityCode, r.community]))];
  const data = comms.map(([code, name]) => {
    const rs = v.rows.filter((r) => r.communityCode === code);
    return { code, name, counts: t.stages.filter((s) => s.code !== "X").map((s) => ({ s, n: rs.filter((r) => r.stage === s.code).length })), x: rs.filter((r) => r.stage === "X").length, total: rs.length };
  });
  const max = Math.max(1, ...data.map((d) => d.total));
  const W = 900, labelW = 210, barH = 30, gap = 16, plotW = W - labelW - 150;
  const H = data.length * (barH + gap) + 26;
  const x = (n: number) => (n / max) * plotW;
  return (
    <figure className="chart">
      <StageLegend t={t} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Implementation stage by lead community, ${v.period}`}>
        {data.map((d, k) => {
          const y = k * (barH + gap) + 4;
          let acc = 0;
          const assessed = d.total - d.x;
          return (
            <g key={d.code}>
              <text x={labelW - 10} y={y + barH / 2 + 4} fontSize="13" fill={INK} textAnchor="end">{d.name}</text>
              {d.counts.map(({ s, n }) => {
                if (!n) return null;
                const x0 = labelW + x(acc); const w = Math.max(0, x(n) - 2); acc += n;
                return (
                  <a key={s.code} href={`/charts?month=${v.period}#q-${d.code}-${s.code}`}>
                    <title>{`${d.name} – ${s.label}: ${n} question(s)`}</title>
                    <rect x={x0} y={y} width={w} height={barH} rx={3} fill={s.fill} />
                    {w > 22 && <text x={x0 + w / 2} y={y + barH / 2 + 4} fontSize="11.5" fontWeight={700} fill={s.text} textAnchor="middle">{SHORT[s.code] ?? s.code} {n}</text>}
                  </a>
                );
              })}
              <text x={labelW + x(acc) + 8} y={y + barH / 2 + 4} fontSize="12" fill={INK2}>{assessed} assessed{d.x ? ` · ${d.x} not assessed (X)` : ""}</text>
            </g>
          );
        })}
      </svg>
      <div className="table-wrap"><table className="coverage">
        <thead><tr><th>Lead community</th>{t.stages.map((s) => <th key={s.code} className="num">{s.label}</th>)}<th className="num">Assessed</th></tr></thead>
        <tbody>{data.map((d) => (
          <tr key={d.code}><th scope="row">{d.name}</th>
            {t.stages.map((s) => {
              const list = v.rows.filter((r) => r.communityCode === d.code && r.stage === s.code);
              return <td key={s.code} id={`q-${d.code}-${s.code}`} className="num">{list.length ? <span title={list.map((r) => r.code).join(", ")}>{list.length}</span> : <span className="gap">·</span>}</td>;
            })}
            <td className="num">{d.total - d.x} / {d.total}</td></tr>
        ))}
          <tr><th scope="row">All communities</th>{t.stages.map((s) => <td key={s.code} className="num"><strong>{v.stageCounts[s.code] ?? 0}</strong></td>)}<td className="num"><strong>{v.assessed} / {v.total}</strong></td></tr>
        </tbody>
      </table></div>
      <p className="small muted">Distinct active questions for {v.period}. Assessed denominator = questions with a review this month ({v.assessed}); X = no review this month ({v.stageCounts.X}).{v.carriedCount > 0 && <> Review in progress: {v.carriedCount} question(s) not yet reviewed are counted with their latest earlier status ({v.carriedFrom.join(", ")}).</>}</p>
    </figure>
  );
}

const issuesOf = (rows: ActorRow[], f: FamilyId, role?: string) => new Set(rows.filter((r) => r.family === f && (!role || r.role === role)).map((r) => r.issue));

/** Chart 3 — issue-level role matrix: distinct parent issues per actor family and (proposed) role. */
export function RoleMatrixV04({ rows, issueCount }: { rows: ActorRow[]; issueCount: number }) {
  const max = Math.max(1, ...fams.flatMap((f) => ROLES.map((r) => issuesOf(rows, f.id, r).size)));
  const blue = ["#e6f0fd", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced"];
  const shade = (n: number) => (n ? blue[Math.min(4, Math.floor((n / max) * 4.999))] : "transparent");
  return (
    <figure className="chart">
      <div className="table-wrap"><table className="coverage">
        <thead><tr><th>Actor family</th>{ROLES.map((r) => <th key={r} className="num">{ROLE_LABEL[r]} (proposed)</th>)}</tr></thead>
        <tbody>{fams.map((f) => (
          <tr key={f.id}><th scope="row">{f.label}</th>
            {ROLES.map((r) => { const s = issuesOf(rows, f.id, r); return <td key={r} className="num" style={{ background: shade(s.size) }} title={[...s].sort().map((i) => `#${i}`).join(", ")}>{s.size || <span className="gap">·</span>}</td>; })}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Distinct parent issues (of {issueCount}) in which each family is proposed for each role. Role map version: workbook baseline of 27 Nov 2026 (static; roles are not reviewed monthly). Suggested roles, not confirmed participation.</p>
    </figure>
  );
}

/** Chart 4 — selected month's stage distribution of the questions associated with each family (deduped per family). */
export function FamilyStages({ v, t, rows }: { v: MonthView; t: Terms; rows: ActorRow[] }) {
  const data = fams.map((f) => {
    const iss = issuesOf(rows, f.id);
    const qs = v.rows.filter((r) => iss.has(r.parent)); // each active ID once per family
    return { ...f, qs, counts: t.stages.map((s) => ({ s, n: qs.filter((r) => r.stage === s.code).length })) };
  });
  const max = Math.max(1, ...data.map((d) => d.qs.length));
  const W = 900, labelW = 240, barH = 26, gap = 13, plotW = W - labelW - 110;
  const H = data.length * (barH + gap) + 6;
  return (
    <figure className="chart">
      <StageLegend t={t} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Implementation stage of questions associated with each actor family, ${v.period}`}>
        {data.map((d, k) => {
          const y = k * (barH + gap) + 3;
          let acc = 0;
          return (
            <g key={d.id}>
              <text x={labelW - 10} y={y + barH / 2 + 4} fontSize="12.5" fill={INK} textAnchor="end">{d.label}</text>
              {d.counts.map(({ s, n }) => {
                if (!n) return null;
                const x0 = labelW + (acc / max) * plotW; const w = Math.max(0, (n / max) * plotW - 2); acc += n;
                return <g key={s.code}><title>{`${d.label} – ${s.label}: ${n}`}</title><rect x={x0} y={y} width={w} height={barH} rx={3} fill={s.fill} />
                  {w > 20 && <text x={x0 + w / 2} y={y + barH / 2 + 4} fontSize="11" fontWeight={700} fill={s.text} textAnchor="middle">{SHORT[s.code] ?? s.code} {n}</text>}</g>;
              })}
              <text x={labelW + (acc / max) * plotW + 6} y={y + barH / 2 + 4} fontSize="12" fill={INK2}>{d.qs.length} questions</text>
            </g>
          );
        })}
      </svg>
      <p className="small muted">For {v.period}. A question is associated with a family when the family is proposed for any of the five roles on its parent issue; each active ID is counted once per family. Families overlap: the same question can appear under several families, so the bars must not be added up.</p>
    </figure>
  );
}

/** Chart 5 — movement since the previous month: which questions progressed, stayed stable or regressed. */
export function MovementChart({ v, t }: { v: MonthView; t: Terms }) {
  const groups: { key: string; title: string; rows: MonthRow[] }[] = [
    { key: "Progressed", title: "▲ Progressed", rows: v.rows.filter((r) => r.comparison === "Progressed") },
    { key: "Regressed", title: "▼ Regressed", rows: v.rows.filter((r) => r.comparison === "Regressed") },
    { key: "Stable", title: "Stable", rows: v.rows.filter((r) => r.comparison === "Stable") },
    { key: "First observation", title: "First observation", rows: v.rows.filter((r) => r.comparison === "First observation") },
    { key: "No review", title: "Not reviewed this month", rows: v.rows.filter((r) => r.comparison === "No review") },
  ];
  const label = (code: string) => termOf(t.stages, code).label;
  if (!v.prevStatus) return <p className="small muted">{v.prevPeriod} has no review on record: the comparison starts with the next month.</p>;
  return (
    <figure className="chart">
      <div className="gaps">
        {groups.slice(0, 3).map((g) => <div key={g.key} className="gap-box neutral"><div className="big">{g.rows.length}</div><div><strong>{g.title}</strong></div></div>)}
      </div>
      <div className="grid3">
        {groups.filter((g) => g.key !== "Stable" && g.rows.length).map((g) => (
          <div key={g.key}><h3>{g.title} ({g.rows.length})</h3>
            <ul className="small">{g.rows.map((r) => <li key={r.code}><Link href={`/questions/${r.code}?month=${v.period}`}>{r.code}</Link> {r.title}
              {(g.key === "Progressed" || g.key === "Regressed") && <span className="muted"> — {label(r.prev?.readiness ?? "X")} → {label(r.stage)}</span>}</li>)}</ul></div>
        ))}
      </div>
    </figure>
  );
}

/** Compact data table for accessibility/print (same rows as Chart 1). */
export function MonthTable({ v, t }: { v: MonthView; t: Terms }) {
  return (
    <details className="chart-table">
      <summary className="small">Show data table ({v.rows.length} questions)</summary>
      <div className="table-wrap"><table>
        <thead><tr><th>ID</th><th>Question</th><th>Status</th><th>Compared with {v.prevPeriod}</th><th>Next milestone</th></tr></thead>
        <tbody>{v.rows.map((r) => (
          <tr key={r.code}><td className="code"><Link href={`/questions/${r.code}?month=${v.period}`}>{r.code}</Link></td><td>{r.title}</td>
            <td>{termOf(t.stages, r.stage).label}</td>
            <td>{r.comparison}{r.editorial ? " (editorial)" : ""}</td><td className="small">{r.obs?.next_milestone ?? ""}</td></tr>
        ))}</tbody>
      </table></div>
    </details>
  );
}

