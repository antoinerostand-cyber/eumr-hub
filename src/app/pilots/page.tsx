import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listPilots } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Codes, Flash, VBadge, VList, type SP } from "@/components/ui";

export default async function PilotsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { rows, v } = await withUser(user.id, async (db) => ({ rows: await listPilots(db, {}), v: await loadVocab(db) }));
  return (
    <>
      <h1>Pilot register</h1>
      <p className="lede">Real-world pilots, kept separate from generic solutions and provider claims. Technical success is distinguished from competent-authority acceptance; missing results and approvals are marked explicitly.</p>
      <Flash sp={sp} />
      <div className="actions">
        <Link className="btn secondary" href="/pilots/template">Printable pilot assessment template</Link>
        {canCreate(user) && <Link className="btn" href="/new/pilot">Add pilot</Link>}
      </div>
      <form action="/pilots/compare" method="get">
        <div className="table-wrap"><table>
          <thead><tr><th></th><th>ID</th><th>Pilot</th><th>Solutions</th><th>Issues</th><th>Maturity</th><th>Evidence</th><th>Results</th><th>Regulatory</th><th>Written decisions</th><th>Emissions effect</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}><td><input type="checkbox" name="c" value={p.code} aria-label={`Compare ${p.code}`} /></td><td className="code"><Link href={`/pilots/${p.code}`}>{p.code}</Link></td><td>{p.title}</td>
              <td className="small"><Codes codes={p.solution_codes} base="/solutions" /></td><td className="small"><Codes codes={p.issue_codes} base="/issues" /></td>
              <td><VBadge v={v} vocab="maturity" code={p.maturity} /></td><td className="small"><VList v={v} vocab="evidence_quality" codes={p.evidence_quality} /></td>
              <td>{p.results_status === "not_reported" ? <span className="badge warn">not reported</span> : p.results_status.replaceAll("_", " ")}</td>
              <td><VBadge v={v} vocab="regulatory_status" code={p.regulatory_status} /></td><td className="num">{p.decision_count || <span className="badge warn">none</span>}</td>
              <td><VBadge v={v} vocab="environmental_effect" code={p.environmental_effect} /></td></tr>
          ))}</tbody>
        </table></div>
        <div className="actions"><button type="submit" className="secondary">Compare selected</button></div>
      </form>
    </>
  );
}
