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
/*
 * Traffic-light scale requested by the user (red = open → green = resolved). Red and dark green are
 * close for protan/deutan readers, so every mark ALSO carries the state name or count as text and a
 * legend is always shown: colour is never the only cue.
 */
export const RAMP: Record<string, { fill: string; ink: string; short: string }> = {
  open: { fill: "#c62d2d", ink: "#ffffff", short: "No route" },
  candidate_solutions: { fill: "#ee7d33", ink: "#191919", short: "Options" },
  under_validation: { fill: "#f2c94c", ink: "#191919", short: "Testing" },
  partially_resolved: { fill: "#3f9d5a", ink: "#ffffff", short: "Partly proven" },
  resolved: { fill: "#1e7b3a", ink: "#ffffff", short: "Proven" },
  not_assessed: { fill: "#d6d6d6", ink: "#191919", short: "n/a" },
};
const INK = "#191919", INK2 = "#666666", GRID = "#e7e7e7", AXIS = "#c2c2c2";
const lbl = (v: VocabMap, code: string) => v.get("readiness")?.find((t) => t.code === code)?.label ?? code;

/** Plain-language meaning of each readiness state (methodology term in brackets). */
export const PLAIN: Record<string, string> = {
  open: "No route: no documented solution yet (Open)",
  candidate_solutions: "Options: possible solutions identified, not yet proven (Candidate solutions)",
  under_validation: "Testing: a solution is being tested (Under validation)",
  partially_resolved: "Partly proven: works in a limited case (Partially resolved)",
  resolved: "Proven: works across the scope, accepted where required (Resolved)",
};

export function ReadinessLegend({ states = [...READINESS_ORDER] }: { v?: VocabMap; states?: string[] }) {
  return (
    <div className="chart-legend" aria-hidden="true">
      {states.map((s) => (
        <span key={s}><span className="swatch" style={{ background: RAMP[s].fill }} /> {PLAIN[s] ?? s}</span>
      ))}
    </div>
  );
}

/* Evidence level of a sub-question: strongest evidence type recorded on it or on evidence items linked to it. */
export const EVIDENCE_LEVELS = ["none", "reported", "published", "independent", "verified"] as const;
export const EV_SCALE: Record<string, { fill: string; ink: string; short: string; plain: string }> = {
  none: { fill: "#c62d2d", ink: "#ffffff", short: "No evidence", plain: "No evidence recorded yet (not assessed in the register)" },
  reported: { fill: "#ee7d33", ink: "#191919", short: "Reported", plain: "Reported: stakeholder statement only, not checked" },
  published: { fill: "#f2c94c", ink: "#191919", short: "Published", plain: "Published: public methodology, case or guidance" },
  independent: { fill: "#3f9d5a", ink: "#ffffff", short: "Independent", plain: "Independent: independent assessment or peer-reviewed" },
  verified: { fill: "#1e7b3a", ink: "#ffffff", short: "Verified", plain: "Verified: audited or verified evidence" },
};
export function evidenceLevel(codes: string[]): (typeof EVIDENCE_LEVELS)[number] {
  if (codes.includes("audited_verified")) return "verified";
  if (codes.some((c) => c === "independent_assessment" || c === "peer_reviewed")) return "independent";
  if (codes.some((c) => c.startsWith("published"))) return "published";
  if (codes.includes("stakeholder_reported")) return "reported";
  return "none";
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

/** 3. Sub-issue readiness by lead community (stacked, same scale as chart 1). */
export function SubIssueReadiness({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  const rows = d.communities.map((c) => {
    const counts = READINESS_ORDER.map((r) => d.subReadiness.filter((x) => x.community_code === c.code && x.readiness === r).reduce((a, x) => a + x.n, 0));
    return { ...c, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  const max = Math.max(1, ...rows.map((r) => r.total));
  const W = 720, labelW = 210, barH = 30, gap = 18, top = 8, plotW = W - labelW - 40;
  const H = top + rows.length * (barH + gap) + 24;
  const x = (n: number) => (n / max) * plotW;
  const ticks = Array.from({ length: Math.floor(max / 5) + 1 }, (_, k) => k * 5);
  return (
    <figure className="chart">
      <ReadinessLegend v={v} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sub-issue readiness by lead community, stacked bars">
        {ticks.map((k) => (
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
                const w = Math.max(0, x(n) - 2);
                acc += n;
                const mark = (
                  <g>
                    <title>{`${r.name} – ${lbl(v, s)}: ${n} sub-issue${n > 1 ? "s" : ""}`}</title>
                    <rect x={x0} y={y} width={w} height={barH} rx={3} fill={RAMP[s].fill} />
                    {w > 16 && <text x={x0 + w / 2} y={y + barH / 2 + 4} fontSize="12" fill={RAMP[s].ink} textAnchor="middle">{n}</text>}
                  </g>
                );
                return link ? <a key={s} href={`/issues?community=${r.code}&expand=1`}>{mark}</a> : <g key={s}>{mark}</g>;
              })}
              <text x={labelW + x(r.total) + 6} y={y + barH / 2 + 4} fontSize="12" fill={INK2}>{r.total}</text>
            </g>
          );
        })}
      </svg>
      <DataTable caption="Sub-issues by lead community and readiness" head={["Lead community", ...READINESS_ORDER.map((s) => lbl(v, s)), "Total"]}
        rows={rows.map((r) => [r.name, ...r.counts, r.total])} />
    </figure>
  );
}

type Scale = Record<string, { fill: string; ink: string; short: string }>;
type CellInfo = { state: string; tip: string };

/** Generic issue × sub-question grid, grouped by lead community. */
function GridMap({ d, scale, legend, subCell, link, label }: {
  d: ChartData; scale: Scale; legend: React.ReactNode; link: boolean; label: string;
  subCell: (s: ChartData["subs"][number]) => CellInfo;
}) {
  const maxSubs = Math.max(1, ...d.issues.map((i) => d.subs.filter((s) => s.parent === i.code).length));
  const W = 900, labelW = 262, cellW = (W - labelW - 8) / maxSubs, rowH = 32, headH = 22;
  const perLine = Math.floor((cellW - 10) / 4.9);
  type Line = { kind: "head"; name: string } | { kind: "issue"; i: ChartData["issues"][number] };
  const lines: Line[] = [];
  for (const c of d.communities) {
    const its = d.issues.filter((i) => i.communityCode === c.code);
    if (!its.length) continue;
    lines.push({ kind: "head", name: c.name });
    its.forEach((i) => lines.push({ kind: "issue", i }));
  }
  let y = 22;
  const rows = lines.map((l) => { const top = y; y += l.kind === "head" ? headH : rowH; return { l, top }; });
  const H = y + 4;
  const cell = (x: number, top: number, w: number, code: string, info: CellInfo, href: string, name: string) => {
    const c = scale[info.state] ?? RAMP.not_assessed;
    const lines2 = wrap(`${code} ${name}`, perLine, 2);
    const g = (
      <g>
        <title>{`${code} – ${info.tip}`}</title>
        <rect x={x + 1} y={top + 2} width={w - 2} height={rowH - 4} rx={3} fill={c.fill} />
        <text x={x + 6} y={top + (lines2.length === 1 ? rowH / 2 + 3.5 : rowH / 2 - 2)} fontSize="9" fill={c.ink}>
          {lines2.map((l, k) => <tspan key={k} x={x + 6} dy={k ? 10.5 : 0}>{k === 0 ? <><tspan fontWeight={700}>{code}</tspan>{"\u00a0" + l.slice(code.length).trimStart()}</> : l}</tspan>)}
        </text>
      </g>
    );
    return link ? <a key={code} href={href}>{g}</a> : <g key={code}>{g}</g>;
  };
  return (
    <figure className="chart">
      {legend}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <text x={labelW + (cellW * maxSubs) / 2} y={14} fontSize="11" fill={INK2} textAnchor="middle">Sub-questions (investigation questions)</text>
        {rows.map(({ l, top }, k) => {
          if (l.kind === "head") return <text key={`h${k}`} x={0} y={top + 16} fontSize="12.5" fontWeight="700" fill={INK}>{l.name}</text>;
          const i = l.i;
          const subs = d.subs.filter((s) => s.parent === i.code);
          const t = i.title.length > 38 ? i.title.slice(0, 37) + "…" : i.title;
          return (
            <g key={i.code}>
              {link ? <a href={`/issues/${i.code}`}><text x={8} y={top + rowH / 2 + 4} fontSize="12" fill={INK}><tspan fontWeight="600">#{i.code}</tspan> {t}</text></a>
                : <text x={8} y={top + rowH / 2 + 4} fontSize="12" fill={INK}><tspan fontWeight="600">#{i.code}</tspan> {t}</text>}
              {subs.map((s, n) => cell(labelW + n * cellW, top, cellW, s.code, subCell(s), `/sub-issues/${s.code}`, s.title))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Word-wrap into at most `max` lines of `width` characters; ellipsis on overflow (full text in the tooltip). */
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

/** 1. Readiness map. */
export function ReadinessMap({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  return (
    <>
      <GridMap d={d} scale={RAMP} link={link} label="Readiness map of all sub-questions"
        legend={<ReadinessLegend />}
        subCell={(s) => ({ state: s.readiness, tip: `${s.title}: ${PLAIN[s.readiness] ?? lbl(v, s.readiness)}` })} />
      {(() => {
        const reportedOnly = d.subs.filter((s) => ["under_validation", "partially_resolved", "resolved"].includes(s.readiness)
          && evidenceLevel([...(s.evidence_quality ?? []), ...(s.item_quality ?? [])]) === "reported");
        return reportedOnly.length ? (
          <p className="small muted">Note: {reportedOnly.map((s) => s.code).join(", ")} rest only on information reported by the stakeholder running the test; it has not been independently checked.</p>
        ) : null;
      })()}
      <DataTable caption="Sub-questions by readiness" head={["Issue", "Sub-question", "Title", "Readiness"]}
        rows={d.subs.map((s) => [s.parent, s.code, s.title, lbl(v, s.readiness)])} />
    </>
  );
}

/** 2. Evidence map: strongest evidence recorded per sub-question. */
export function EvidenceMap({ d, v, link = true }: { d: ChartData; v: VocabMap; link?: boolean }) {
  const subLevel = (s: ChartData["subs"][number]) => evidenceLevel([...(s.evidence_quality ?? []), ...(s.item_quality ?? [])]);
  const regTip = (s: ChartData["subs"][number]) => `maturity ${lbl2(v, "maturity", s.maturity)}, regulatory ${lbl2(v, "regulatory_status", s.regulatory_status)}, ${s.context_sources} context source(s), ${s.items} evidence item(s)`;
  return (
    <>
      <GridMap d={d} scale={EV_SCALE} link={link} label="Evidence map of all sub-questions"
        legend={<div className="chart-legend" aria-hidden="true">{EVIDENCE_LEVELS.map((l) => <span key={l}><span className="swatch" style={{ background: EV_SCALE[l].fill }} /> {EV_SCALE[l].plain}</span>)}</div>}
        subCell={(s) => { const l = subLevel(s); return { state: l, tip: `${s.title}: ${EV_SCALE[l].plain}; ${regTip(s)}` }; }} />
      <p className="small muted">Context sources cited by the register (laws, guidance, reports) describe the problem; they are not counted as evidence that a solution works.</p>
      <DataTable caption="Evidence level per sub-question" head={["Sub-question", "Title", "Evidence level", "Maturity", "Regulatory status", "Context sources", "Evidence items"]}
        rows={d.subs.map((s) => [s.code, s.title, EV_SCALE[subLevel(s)].short, lbl2(v, "maturity", s.maturity), lbl2(v, "regulatory_status", s.regulatory_status), s.context_sources, s.items])} />
    </>
  );
}
const lbl2 = (v: VocabMap, vocab: string, code: string) => v.get(vocab)?.find((t) => t.code === code)?.label ?? code;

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
  const withOpen = d.issues.filter((i) => d.subs.some((s) => s.parent === i.code && s.readiness === "open"));
  const twoOpen = d.issues.filter((i) => d.subs.filter((s) => s.parent === i.code && s.readiness === "open").length >= 2);
  const moving = d.subs.filter((s) => ["under_validation", "partially_resolved", "resolved"].includes(s.readiness));
  const evLevels = d.subs.map((s) => evidenceLevel([...(s.evidence_quality ?? []), ...(s.item_quality ?? [])]));
  const evCount = (l: string) => evLevels.filter((x) => x === l).length;
  const reported = d.subs.filter((_, k) => evLevels[k] === "reported").map((s) => s.code);
  return {
    evidence: `${evCount("none")} of ${d.subs.length} sub-questions have no evidence recorded at all. ${evCount("reported")} rest only on stakeholder statements (${reported.join(", ")}), ${evCount("published")} on published material, and ${evCount("independent") + evCount("verified")} on independent or verified evidence. Most of the register describes problems; proof that solutions work is still to be collected.`,
    map: `${subOpen} of ${subTotal} sub-questions (${Math.round((subOpen / Math.max(1, subTotal)) * 100)}%) have no documented route yet; they touch ${withOpen.length} of ${n} issues. Only ${moving.length} sub-questions are being tested or beyond (${moving.map((s) => s.code).join(", ")}); ${d.subs.filter((s) => s.readiness === "resolved").length} proven. Issues with two or more questions without a route: ${codes(twoOpen) || "none"}.`,
    readiness: `${cand.length} of ${n} issues have candidate solutions but incomplete evidence or acceptance; ${open.length} are open (${codes(open)}); ${adv.length} are under validation or partially resolved (${codes(adv)}); ${res.length} resolved. Readiness is a provisional editorial judgement, not a compliance score.`,
    impact: `${hh.length} issues combine the highest impact and highest effort (${codes(hh)}). ${hl.length ? `${hl.length} high-impact issues need comparatively low effort (${codes(hl)}).` : "No high-impact issue is rated low effort."} Impact and effort are the workbook's unconfirmed 1–4 prioritisation inputs.`,
    sub: `At the level of the ${subTotal} investigation questions, ${subOpen} (${Math.round((subOpen / Math.max(1, subTotal)) * 100)}%) have no documented route yet, and ${subAdv} are under validation or beyond. Detailed questions are less advanced than the issue-level picture suggests.`,
    coverage: `${none("evidence")} of ${n} issues have no evidence item linked yet, ${none("pilots")} ${none("pilots") === 1 ? "has" : "have"} no pilot and ${none("solutions")} ${none("solutions") === 1 ? "has" : "have"} no solution or research lead linked. These empty cells are the research agenda.`,
  };
}
