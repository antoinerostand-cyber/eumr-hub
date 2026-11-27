import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listPrecedents } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Codes, filtersFrom, Flash, fmtDate, qs, VBadge, type SP } from "@/components/ui";

const KEYS = ["jurisdiction", "kind", "status", "issue", "q"];

export default async function RegulationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, KEYS);
  const { rows, all, v } = await withUser(user.id, async (db) => ({ rows: await listPrecedents(db, f), all: await listPrecedents(db, {}), v: await loadVocab(db) }));
  const jurisdictions = [...new Set(all.map((r) => r.jurisdiction))].sort();
  return (
    <>
      <h1>Regulatory benchmark</h1>
      <p className="lede">International regulatory experience by jurisdiction and instrument. <strong>Research leads are not documented precedents</strong>: exact provisions, legal status and implementation evidence must be recorded before a lead is treated as a precedent. No automated legal determination.</p>
      <Flash sp={sp} />
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={f.q ?? ""} /></label>
        <label>Jurisdiction<select name="jurisdiction" defaultValue={f.jurisdiction ?? ""}><option value="">All</option>{jurisdictions.map((j) => <option key={j} value={j}>{j}</option>)}</select></label>
        <label>Record kind<select name="kind" defaultValue={f.kind ?? ""}><option value="">All</option><option value="research_lead">Research lead (unverified)</option><option value="documented">Documented precedent</option></select></label>
        <label>Instrument status<select name="status" defaultValue={f.status ?? ""}><option value="">All</option>{(v.get("instrument_status") ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label>Issue ID<input name="issue" defaultValue={f.issue ?? ""} size={4} /></label>
        <button type="submit">Apply</button><Link href="/regulations">Reset</Link>
      </form>
      <div className="actions">
        <Link className="btn secondary" href="/regulations/crosswalk">EUMR legal crosswalk</Link>
        <a className="btn secondary" href={`/export/regulations${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
        {canCreate(user) && <Link className="btn" href="/new/precedent">Add precedent / lead</Link>}
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>ID</th><th>Jurisdiction</th><th>Kind</th><th>Instrument / provision</th><th>Status</th><th>Dates</th><th>Transferability</th><th>Issues</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}><td className="code"><Link href={`/regulations/${p.code}`}>{p.code}</Link></td><td>{p.jurisdiction}</td>
            <td>{p.record_kind === "research_lead" ? <span className="badge lead">research lead</span> : <span className="badge internal">documented</span>}</td>
            <td className="small">{p.instrument ?? <span className="unknown">instrument not identified</span>} {p.provision}</td>
            <td><VBadge v={v} vocab="instrument_status" code={p.instrument_status} /></td>
            <td className="small">{p.effective_date ? `effective ${fmtDate(p.effective_date)} ` : ""}{p.applicability_date ? `applicable ${fmtDate(p.applicability_date)}` : ""}{!p.effective_date && !p.applicability_date && <span className="unknown">unknown</span>}</td>
            <td className="small">{p.transferability ?? <span className="unknown">not assessed</span>}</td>
            <td className="small"><Codes codes={p.issue_codes} base="/issues" /></td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
