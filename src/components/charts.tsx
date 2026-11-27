/*
 * Server-rendered SVG charts (no client JavaScript, print/PDF friendly).
 * - Readiness is ORDINAL: one-hue blue ramp, light → dark (validated: monotone L, visible steps,
 *   light end ≥ 2:1 on white). "Not assessed" is neutral gray.
 * - Hover: native SVG <title> tooltips. Click: each mark links to the filtered records.
 * - Every chart has a data table (accessibility; identity never by colour alone).
 */
import Link from "next/link";
import type { ChartData } from "@/lib/charts";
import type { VocabMap } from "@/lib/vocab";

export const READINESS_ORDER = ["open", "candidate_solutions", "under_validation", "partially_resolved", "resolved"] as const;
export const RAMP: Record<string, { fill: string; ink: string }> = {
  open: { fill: "#84b9f3", ink: "#191919" },
  candidate_solutions: { fill: "#519ced", ink: "#191919" },
  under_validation: { fill: "#257de0", ink: "#ffffff" },
  partially_resolved: { fill: "#1b64be", ink: "#ffffff" },
  resolved: { fill: "#0e3d7e", ink: "#ffffff" },
  not_assessed: { fill: "#d6d6d6", ink: "#191919" },
};
const INK = "#191919", INK2 = "#666666", GRID = "#e7e7e7", AXIS = "#c2c2c2";
const lbl = (v: VocabMap, code: string) => v.get("readiness")?.find((t) => t.code === code)?.label ?? code;

export function ReadinessLegend({ v, states = [...READINESS_ORDER] }: { v: VocabMap; states?: string[] }) {
  return (
    <div className="chart-legend" aria-hidden="true">
      {states.map((s) => (
        <span key={s}><span className="swatch" style={{ background: RAMP[s].fill }} /> {lbl(v, s)}</span>
      ))}
    </div>
  );
}

/** 1. Horizontal stacked bars: issue readiness by lead community. */
export function ReadinessByCommunity({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  const rows = d.communities.map((c) => {
    const its = d.issues.filter((i) => i.communityCode === c.code);
    return { ...c, total: its.length, counts: READINESS_ORDER.map((r) => its.filter((i) => i.readiness === r).length) };
  });
  const max = Math.max(1, ...rows.map((r) => r.total));
  const W = 720, labelW = 210, barH = 30, gap = 18, top = 8, plotW = W - labelW - 40;
  const H = top + rows.length * (barH + gap) + 24;
  const x = (n: number) => (n / max) * plotW;
  return (
    <figure className="chart">
      <ReadinessLegend v={v} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Issue readiness by lead community, stacked bars">
        {Array.from({ length: max + 1 }, (_, k) => k).filter((k) => k % 2 === 0 || max <= 6).map((k) => (
          <g key={k}>
            <line x1={labelW + x(k)} x2={labelW + x(k)} y1={top - 4} y2={H - 22} stroke={k === 0 ? AXIS : GRID} />
            <text x={labelW + x(k)} y={H - 6} fontSize="11" fill={INK2} textAnchor="middle">{k}</text>
          </g>
        ))}
        {rows.map((r, ri) => {
          const y = top + ri * (barH + gap);
          let acc = 0;
          return (
            <g key={r.code}>
              <text x={labelW - 10} y={y + barH / 2 + 4} fontSize="13" fill={INK} textAnchor="end">{r.name}</text>
              {r.counts.map((n, si) => {
                if (!n) return null;
                const s = READINESS_ORDER[si];
                const x0 = labelW + x(acc);
                const w = Math.max(0, x(n) - 2); // 2px surface gap between segments
                acc += n;
                const mark = (
                  <g>
                    <title>{`${r.name} – ${lbl(v, s)}: ${n} issue${n > 1 ? "s" : ""}`}</title>
                    <rect x={x0} y={y} width={w} height={barH} rx={3} fill={RAMP[s].fill} />
                    {w > 18 && <text x={x0 + w / 2} y={y + barH / 2 + 4} fontSize="12" fill={RAMP[s].ink} textAnchor="middle">{n}</text>}
                  </g>
                );
                return link ? <a key={s} href={`/issues?community=${r.code}&readiness=${s}`}>{mark}</a> : <g key={s}>{mark}</g>;
              })}
              <text x={labelW + x(r.total) + 6} y={y + barH / 2 + 4} fontSize="12" fill={INK2}>{r.total}</text>
            </g>
          );
        })}
      </svg>
      <DataTable
        caption="Issues by lead community and readiness"
        head={["Lead community", ...READINESS_ORDER.map((s) => lbl(v, s)), "Total"]}
        rows={rows.map((r) => [r.name, ...r.counts, r.total])}
      />
    </figure>
  );
}

/** 2. Impact × effort grid; each issue is a labelled dot coloured by readiness. */
export function ImpactEffort({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  const W = 720, H = 470, left = 70, bottom = 50, top = 10, right = 10;
  const cw = (W - left - right) / 4, ch = (H - top - bottom) / 4;
  const placed = d.issues.filter((i) => i.impact && i.effort);
  const missing = d.issues.filter((i) => !i.impact || !i.effort);
  const cells = new Map<string, typeof placed>();
  for (const i of placed) {
    const k = `${i.impact}-${i.effort}`;
    cells.set(k, [...(cells.get(k) ?? []), i]);
  }
  const R = 15;
  return (
    <figure className="chart">
      <ReadinessLegend v={v} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Issues by impact and effort, coloured by readiness">
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={left + k * cw} x2={left + k * cw} y1={top} y2={H - bottom} stroke={k === 0 ? AXIS : GRID} />
            <line x1={left} x2={W - right} y1={top + k * ch} y2={top + k * ch} stroke={k === 4 ? AXIS : GRID} />
          </g>
        ))}
        {[1, 2, 3, 4].map((e) => <text key={`e${e}`} x={left + (e - 0.5) * cw} y={H - bottom + 18} fontSize="12" fill={INK2} textAnchor="middle">{e}</text>)}
        {[1, 2, 3, 4].map((im) => <text key={`i${im}`} x={left - 10} y={top + (4 - im + 0.5) * ch + 4} fontSize="12" fill={INK2} textAnchor="end">{im}</text>)}
        <text x={left + (W - left - right) / 2} y={H - 8} fontSize="12" fill={INK2} textAnchor="middle">Effort (workbook scale 1–4, higher = more effort) →</text>
        <text transform={`translate(16 ${top + (H - top - bottom) / 2}) rotate(-90)`} fontSize="12" fill={INK2} textAnchor="middle">Impact (1–4) →</text>
        <text x={left + 3 * cw + 6} y={top + 16} fontSize="11" fill={INK2}>high impact · high effort</text>
        <text x={left + 6} y={top + 16} fontSize="11" fill={INK2}>high impact · low effort</text>
        {[...cells.entries()].map(([k, list]) => {
          const [im, ef] = k.split("-").map(Number);
          const cx0 = left + (ef - 1) * cw, cy0 = top + (4 - im) * ch;
          const perRow = Math.max(1, Math.floor((cw - 12) / (2 * R + 6)));
          return list.map((i, n) => {
            const cx = cx0 + 10 + R + (n % perRow) * (2 * R + 6);
            const cy = cy0 + 30 + R + Math.floor(n / perRow) * (2 * R + 6);
            const c = RAMP[i.readiness] ?? RAMP.not_assessed;
            const dot = (
              <g>
                <title>{`#${i.code} ${i.title} – impact ${i.impact}, effort ${i.effort}, ${lbl(v, i.readiness)}`}</title>
                <circle cx={cx} cy={cy} r={R} fill={c.fill} stroke="#ffffff" strokeWidth={2} />
                <text x={cx} y={cy + 4} fontSize="11" fontWeight="600" fill={c.ink} textAnchor="middle">{i.code}</text>
              </g>
            );
            return link ? <a key={i.code} href={`/issues/${i.code}`}>{dot}</a> : <g key={i.code}>{dot}</g>;
          });
        })}
      </svg>
      {missing.length > 0 && <p className="small muted">Not placed (impact or effort not assessed): {missing.map((i) => `#${i.code}`).join(", ")}</p>}
      <DataTable caption="Issues by impact and effort" head={["Issue", "Title", "Impact", "Effort", "Readiness"]}
        rows={d.issues.map((i) => [i.code, i.title, i.impact ?? "n/a", i.effort ?? "n/a", lbl(v, i.readiness)])} />
    </figure>
  );
}

/** 3. Sub-issue readiness: one horizontal bar per state (single series). */
export function SubIssueReadiness({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  const states = [...READINESS_ORDER, "not_assessed"];
  const counts = states.map((s) => d.subReadiness.filter((r) => r.readiness === s).reduce((a, r) => a + r.n, 0));
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const shown = states.map((s, k) => ({ s, n: counts[k] })).filter((r) => r.n > 0 || r.s !== "not_assessed");
  const max = Math.max(1, ...counts);
  const W = 720, labelW = 170, barH = 24, gap = 12, plotW = W - labelW - 110;
  const H = shown.length * (barH + gap) + 4;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sub-issues by readiness">
        <line x1={labelW} x2={labelW} y1={0} y2={H} stroke={AXIS} />
        {shown.map(({ s, n }, k) => {
          const y = k * (barH + gap) + 2;
          const w = (n / max) * plotW;
          const bar = (
            <g>
              <title>{`${lbl(v, s)}: ${n} of ${total} sub-issues`}</title>
              <rect x={labelW} y={y} width={Math.max(n ? 4 : 0, w)} height={barH} rx={3} fill={RAMP[s].fill} />
            </g>
          );
          return (
            <g key={s}>
              <text x={labelW - 10} y={y + barH / 2 + 4} fontSize="13" fill={INK} textAnchor="end">{lbl(v, s)}</text>
              {link ? <a href={`/issues?expand=1`}>{bar}</a> : bar}
              <text x={labelW + w + 8} y={y + barH / 2 + 4} fontSize="12" fill={INK}>{n} <tspan fill={INK2}>({Math.round((n / total) * 100)}%)</tspan></text>
            </g>
          );
        })}
      </svg>
      <DataTable caption="Sub-issues by readiness" head={["Readiness", "Sub-issues", "Share"]}
        rows={shown.map(({ s, n }) => [lbl(v, s), n, `${Math.round((n / total) * 100)}%`])} />
    </figure>
  );
}

/** 4. Evidence coverage: issue × record type, numbers in cells, shading relative to each column's maximum. */
export function CoverageTable({ d, link = true }: { d: ChartData; link?: boolean }) {
  const cols: [keyof ChartData["issues"][number], string][] = [
    ["subs", "Sub-issues"], ["sources", "Sources"], ["solutions", "Solutions / leads"], ["pilots", "Pilots"],
    ["evidence", "Evidence items"], ["precedents", "Regulatory leads"], ["actions", "Open actions"],
  ];
  const max = Object.fromEntries(cols.map(([k]) => [k, Math.max(1, ...d.issues.map((i) => Number(i[k])))]));
  const shade = (n: number, m: number) => {
    if (!n) return "transparent";
    const steps = ["#cce3fd", "#b6d5f8", "#9dc8f7", "#84b9f3", "#6aabf1"]; // sequential blue, light end
    return steps[Math.min(steps.length - 1, Math.floor((n / m) * (steps.length - 1)))];
  };
  return (
    <figure className="chart">
      <div className="table-wrap">
        <table className="coverage">
          <caption className="small muted" style={{ textAlign: "left", padding: 4 }}>Counts of linked records you can access. Shading is relative to each column’s maximum; an empty cell means no linked record — a research gap, not proof that nothing exists.</caption>
          <thead><tr><th>Issue</th>{cols.map(([, l]) => <th key={l} className="num">{l}</th>)}</tr></thead>
          <tbody>{d.issues.map((i) => (
            <tr key={i.code}>
              <th scope="row" className="small">{link ? <Link href={`/issues/${i.code}`}>#{i.code}</Link> : `#${i.code}`} {i.title}</th>
              {cols.map(([k]) => {
                const n = Number(i[k]);
                return <td key={String(k)} className="num" style={{ background: shade(n, max[k as string]) }}>{n || <span className="gap">·</span>}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </figure>
  );
}

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="chart-table">
      <summary className="small">Show data table</summary>
      <table>
        <caption className="skip">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className={typeof c === "number" ? "num" : ""}>{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

/** Data-derived "what this shows" sentences (no editorial claims beyond the numbers). */
export function storyLines(d: ChartData) {
  const n = d.issues.length;
  const by = (r: string) => d.issues.filter((i) => i.readiness === r);
  const open = by("open"), cand = by("candidate_solutions"), adv = [...by("under_validation"), ...by("partially_resolved")], res = by("resolved");
  const subTotal = d.subReadiness.reduce((a, r) => a + r.n, 0);
  const subOpen = d.subReadiness.filter((r) => r.readiness === "open").reduce((a, r) => a + r.n, 0);
  const subAdv = d.subReadiness.filter((r) => ["under_validation", "partially_resolved", "resolved"].includes(r.readiness)).reduce((a, r) => a + r.n, 0);
  const hh = d.issues.filter((i) => i.impact === 4 && i.effort === 4);
  const hl = d.issues.filter((i) => i.impact === 4 && (i.effort ?? 9) <= 2);
  const none = (k: "evidence" | "pilots" | "solutions") => d.issues.filter((i) => !i[k]).length;
  const codes = (l: { code: string }[]) => l.map((i) => `#${i.code}`).join(", ");
  return {
    readiness: `${cand.length} of ${n} issues have candidate solutions but incomplete evidence or acceptance; ${open.length} are open (${codes(open)}); ${adv.length} are under validation or partially resolved (${codes(adv)}); ${res.length} resolved. Readiness is a provisional editorial judgement, not a compliance score.`,
    impact: `${hh.length} issues combine the highest impact and highest effort (${codes(hh)}). ${hl.length ? `${hl.length} high-impact issues need comparatively low effort (${codes(hl)}).` : "No high-impact issue is rated low effort."} Impact and effort are the workbook's unconfirmed 1–4 prioritisation inputs.`,
    sub: `At the level of the ${subTotal} investigation questions, ${subOpen} (${Math.round((subOpen / Math.max(1, subTotal)) * 100)}%) have no documented route yet, and ${subAdv} are under validation or beyond. Detailed questions are less advanced than the issue-level picture suggests.`,
    coverage: `${none("evidence")} of ${n} issues have no evidence item linked yet, ${none("pilots")} have no pilot and ${none("solutions")} have no solution or research lead linked. These empty cells are the research agenda.`,
  };
}
