import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listPilots } from "@/lib/queries";
import { label, labels, loadVocab } from "@/lib/vocab";
import type { SP } from "@/components/ui";

const FIELDS: [string, string][] = [
  ["objective", "Use case / objective"], ["chain_configuration", "Chain configuration"], ["geography", "Geography"], ["scope", "Scope"],
  ["design", "Method / design"], ["success_criteria", "Success criteria"], ["data_completeness", "Data completeness"], ["results", "Results"],
  ["uncertainties", "Uncertainties"], ["assurance", "Assurance"], ["authority_involvement", "Authority involvement"],
  ["acceptance_scope", "Acceptance scope"], ["replication_limits", "Replication conditions / limits"],
];

export default async function ComparePilots({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const codes = ([] as string[]).concat(sp.c ?? []).filter(Boolean);
  const { rows, all, v } = await withUser(user.id, async (db) => ({ rows: codes.length ? await listPilots(db, { codes: codes.join(",") }) : [], all: await listPilots(db, {}), v: await loadVocab(db) }));
  return (
    <>
      <p className="small"><Link href="/pilots">Pilots</Link></p>
      <h1>Compare pilots</h1>
      <form className="filters" method="get"><div className="checks">{all.map((p) => <label key={p.code}><input type="checkbox" name="c" value={p.code} defaultChecked={codes.includes(p.code)} /> {p.code} {p.title}</label>)}</div><button type="submit">Compare</button></form>
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Dimension</th>{rows.map((p) => <th key={p.code}>{p.code}<br />{p.title}</th>)}</tr></thead>
          <tbody>
            <tr><th>Maturity / evidence</th>{rows.map((p) => <td key={p.code}>{label(v, "maturity", p.maturity)} · {labels(v, "evidence_quality", p.evidence_quality)}</td>)}</tr>
            <tr><th>Results status</th>{rows.map((p) => <td key={p.code}>{p.results_status.replaceAll("_", " ")}</td>)}</tr>
            <tr><th>Regulatory status / written decisions</th>{rows.map((p) => <td key={p.code}>{label(v, "regulatory_status", p.regulatory_status)} · {p.decision_count} written decision(s)</td>)}</tr>
            <tr><th>Environmental effect</th>{rows.map((p) => <td key={p.code}>{label(v, "environmental_effect", p.environmental_effect)}</td>)}</tr>
            {FIELDS.map(([k, l]) => <tr key={k}><th>{l}</th>{rows.map((p) => <td key={p.code} className="small">{p[k] ?? <span className="unknown">Unknown / not reported</span>}</td>)}</tr>)}
          </tbody>
        </table></div>
      ) : <p className="unknown">Select pilots to compare.</p>}
    </>
  );
}
