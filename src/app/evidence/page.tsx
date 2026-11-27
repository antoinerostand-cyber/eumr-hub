import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listEvidence, listSources } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { Codes, filtersFrom, Flash, qs, VBadge, VList, type SP, Access } from "@/components/ui";

const KEYS = ["q", "type", "review", "public", "issue", "year", "evidence"];

export default async function EvidencePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, KEYS);
  const tab = sp.tab === "items" ? "items" : "sources";
  const { sources, items, v } = await withUser(user.id, async (db) => ({
    sources: tab === "sources" ? await listSources(db, f) : [], items: tab === "items" ? await listEvidence(db, f) : [], v: await loadVocab(db),
  }));
  return (
    <>
      <h1>Evidence and sources</h1>
      <p className="lede">Sources are references with scope and limitations; evidence items are specific claims or observations linked to sources with exact locators. A public URL does not authorise publishing derived assessments. Stakeholder-reported inputs are not public evidence.</p>
      <Flash sp={sp} />
      <div className="actions">
        <Link className={`btn ${tab === "sources" ? "" : "secondary"}`} href="/evidence">Sources</Link>
        <Link className={`btn ${tab === "items" ? "" : "secondary"}`} href="/evidence?tab=items">Evidence items</Link>
        {canCreate(user) && <Link className="btn secondary" href="/new/source">Add source</Link>}
        {canCreate(user) && <Link className="btn secondary" href="/new/evidence">Add evidence item</Link>}
        <a className="btn secondary" href={`/export/${tab === "items" ? "evidence" : "sources"}${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
      </div>
      <form className="filters" method="get">
        <input type="hidden" name="tab" value={tab} />
        <label>Search (title, ID, publisher…)<input name="q" defaultValue={f.q ?? ""} /></label>
        <label>Issue ID<input name="issue" defaultValue={f.issue ?? ""} size={4} /></label>
        {tab === "sources" ? (
          <>
            <label>Type contains<input name="type" defaultValue={f.type ?? ""} /></label>
            <label>Year<input name="year" defaultValue={f.year ?? ""} size={5} /></label>
            <label>Review<select name="review" defaultValue={f.review ?? ""}><option value="">All</option>{(v.get("source_review") ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
            <label>Public<select name="public" defaultValue={f.public ?? ""}><option value="">All</option><option value="yes">Public source</option><option value="no">Not public</option></select></label>
          </>
        ) : (
          <label>Evidence type<select name="evidence" defaultValue={f.evidence ?? ""}><option value="">All</option>{(v.get("evidence_quality") ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        )}
        <button type="submit">Apply</button>
      </form>
      {tab === "sources" ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Title</th><th>Date / edition</th><th>Type</th><th>Scope and limitations</th><th>Review</th><th>Cited by issues</th></tr></thead>
          <tbody>{sources.map((s) => (
            <tr key={s.id}><td className="code"><Link href={`/evidence/sources/${s.code}`}>{s.code}</Link></td>
              <td>{safeUrl(s.uri) ? <a href={safeUrl(s.uri)!} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a> : s.title} {!s.is_public_source && <span className="badge warn">not public</span>} {s.link_status !== "unchecked" && s.link_status !== "ok" && <span className="badge restricted">{s.link_status} link</span>}</td>
              <td className="small">{s.edition_text}</td><td className="small">{s.source_type}</td><td className="small">{s.limitations}</td>
              <td className="small"><VBadge v={v} vocab="source_review" code={s.review_state} /></td><td className="small"><Codes codes={s.issue_codes} base="/issues" /></td></tr>
          ))}</tbody>
        </table></div>
      ) : (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Claim / observation</th><th>Provenance</th><th>Type</th><th>Sources</th><th>Issues</th><th>Access</th></tr></thead>
          <tbody>{items.length ? items.map((e) => (
            <tr key={e.id}><td className="code"><Link href={`/evidence/items/${e.code}`}>{e.code}</Link></td><td>{e.claim}</td><td>{e.provenance}</td>
              <td className="small"><VList v={v} vocab="evidence_quality" codes={e.evidence_quality} /></td><td className="small"><Codes codes={e.source_codes} base="/evidence/sources" /></td>
              <td className="small"><Codes codes={e.issue_codes} base="/issues" /></td><td><Access level={e.access_level} /></td></tr>
          )) : <tr><td colSpan={7} className="unknown">No accessible evidence items yet.</td></tr>}</tbody>
        </table></div>
      )}
    </>
  );
}
