import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { getSolution, listSolutions } from "@/lib/queries";
import { label, labels, loadVocab } from "@/lib/vocab";
import type { SP } from "@/components/ui";

export default async function CompareSolutions({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const codes = ([] as string[]).concat(sp.c ?? []).flatMap((c) => c.split(",")).filter(Boolean).slice(0, 6);
  const { rows, all, v } = await withUser(user.id, async (db) => {
    const rows = [];
    for (const c of codes) { const s = await getSolution(db, c); if (s) rows.push(s); }
    return { rows, all: await listSolutions(db, {}), v: await loadVocab(db) };
  });
  const U = (x: string | null | undefined) => (x ? <span style={{ whiteSpace: "pre-wrap" }}>{x}</span> : <span className="unknown">Unknown</span>);
  const lines: [string, (s: (typeof rows)[number]) => React.ReactNode][] = [
    ["Organisation / jurisdiction", (s) => U(s.provider_text)],
    ["Type", (s) => label(v, "solution_type", s.solution_type) + (s.is_research_lead ? " (research lead)" : "")],
    ["Mechanism", (s) => U(s.description)],
    ["Scope / applicability", (s) => U(s.applicability)],
    ["Issues (coverage)", (s) => s.issues.length ? s.issues.map((i: Record<string, string>) => `#${i.code} (${label(v, "coverage", i.coverage)})`).join(", ") : U(null)],
    ["Maturity", (s) => label(v, "maturity", s.maturity)],
    ["Evidence type", (s) => labels(v, "evidence_quality", s.evidence_quality)],
    ["Demonstrated performance / pilots", (s) => s.pilots.length ? s.pilots.map((p: Record<string, string>) => `${p.code}: results ${p.results_status.replaceAll("_", " ")}`).join("; ") : U(null)],
    ["Data / assurance requirements", (s) => U(s.data_assurance_requirements)],
    ["Operational cost (authorised only)", (s) => U(s.cost_performance)],
    ["Regulatory status", (s) => `${label(v, "regulatory_status", s.regulatory_status)} — ${s.decisions.length ? `${s.decisions.length} decision record(s)` : "no regulatory decision recorded"}`],
    ["Environmental effectiveness", (s) => `${label(v, "environmental_effect", s.environmental_effect)}${s.environmental_notes ? ` — ${s.environmental_notes}` : ""}`],
    ["Limitations", (s) => U(s.limitations)],
    ["Open questions / next test", (s) => U(s.gap_next_step)],
    ["Sources", (s) => s.sources.length ? s.sources.map((x: Record<string, string>) => x.code).join(", ") : U(null)],
  ];
  return (
    <>
      <p className="small"><Link href="/solutions">Solutions</Link></p>
      <h1>Compare solutions</h1>
      <p className="lede">Side-by-side view of recorded values only. Missing values are shown as Unknown. This is not a ranking or recommendation.</p>
      <form className="filters" method="get">
        <fieldset><legend>Select up to 6</legend><div className="checks">
          {all.map((s) => <label key={s.code}><input type="checkbox" name="c" value={s.code} defaultChecked={codes.includes(s.code)} /> {s.code} {s.title}</label>)}
        </div></fieldset>
        <button type="submit">Compare</button>
      </form>
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Dimension</th>{rows.map((s) => <th key={s.code}><Link href={`/solutions/${s.code}`}>{s.code}</Link><br />{s.title}</th>)}</tr></thead>
          <tbody>{lines.map(([l, fn]) => <tr key={l}><th scope="row">{l}</th>{rows.map((s) => <td key={s.code} className="small">{fn(s)}</td>)}</tr>)}</tbody>
        </table></div>
      ) : <p className="unknown">Select solutions to compare (e.g. SOL-001 Trace &amp; Claim and SOL-009 Book &amp; Claim).</p>}
    </>
  );
}
