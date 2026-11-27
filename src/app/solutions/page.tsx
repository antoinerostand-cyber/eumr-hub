import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listSolutions } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Codes, filtersFrom, Flash, qs, VBadge, VList, type SP } from "@/components/ui";

const KEYS = ["issue", "type", "maturity", "evidence", "regulatory", "environmental", "product", "provider", "q"];

export default async function SolutionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, KEYS);
  const { rows, v } = await withUser(user.id, async (db) => ({ rows: await listSolutions(db, f), v: await loadVocab(db) }));
  const sel = (name: string, vocab: string, l: string) => (
    <label>{l}<select name={name} defaultValue={f[name] ?? ""}><option value="">All</option>{(v.get(vocab) ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
  );
  return (
    <>
      <h1>Solutions and research leads</h1>
      <p className="lede">Starter inventory, not exhaustive and not a vendor list. Research leads are distinguished from documented solutions. Listing implies no recommendation or endorsement.</p>
      <Flash sp={sp} />
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={f.q ?? ""} /></label>
        <label>Issue ID<input name="issue" defaultValue={f.issue ?? ""} size={5} placeholder="03" /></label>
        <label>Provider / jurisdiction<input name="provider" defaultValue={f.provider ?? ""} /></label>
        {sel("type", "solution_type", "Type")}{sel("maturity", "maturity", "Maturity")}{sel("evidence", "evidence_quality", "Evidence")}
        {sel("regulatory", "regulatory_status", "Regulatory status")}{sel("environmental", "environmental_effect", "Emissions effect")}{sel("product", "product", "Product")}
        <button type="submit">Apply</button><Link href="/solutions">Reset</Link>
      </form>
      <div className="actions">
        <Link className="btn secondary" href="/solutions/matrix">Issue × solution coverage matrix</Link>
        <a className="btn secondary" href={`/export/solutions${qs({ ...f, format: "csv" })}`}>Export CSV</a>
        <a className="btn secondary" href={`/export/solutions${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
        {canCreate(user) && <Link className="btn" href="/new/solution">Add solution / lead</Link>}
      </div>
      <form action="/solutions/compare" method="get">
        <div className="table-wrap"><table>
          <thead><tr><th><span className="skip">Compare</span></th><th>ID</th><th>Solution / lead</th><th>Organisation / jurisdiction</th><th>Type</th><th>Maturity</th><th>Evidence</th><th>Regulatory</th><th>Emissions effect</th><th>Issues</th><th>Gap / next step</th></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id}>
              <td><input type="checkbox" name="c" value={s.code} aria-label={`Compare ${s.code}`} /></td>
              <td className="code"><Link href={`/solutions/${s.code}`}>{s.code}</Link></td>
              <td><Link href={`/solutions/${s.code}`}>{s.title}</Link> {s.is_research_lead && <span className="badge lead">research lead</span>}</td>
              <td className="small">{s.provider_text}</td><td><VBadge v={v} vocab="solution_type" code={s.solution_type} /></td>
              <td><VBadge v={v} vocab="maturity" code={s.maturity} /></td><td className="small"><VList v={v} vocab="evidence_quality" codes={s.evidence_quality} /></td>
              <td><VBadge v={v} vocab="regulatory_status" code={s.regulatory_status} /></td><td><VBadge v={v} vocab="environmental_effect" code={s.environmental_effect} /></td>
              <td className="small"><Codes codes={s.issue_codes} base="/issues" /></td><td className="small">{s.gap_next_step}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <div className="actions"><button type="submit" className="secondary">Compare selected</button></div>
      </form>
    </>
  );
}
