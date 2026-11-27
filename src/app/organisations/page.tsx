import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listCommunities, listOrganisations } from "@/lib/queries";
import { filtersFrom, qs, type SP } from "@/components/ui";

const KEYS = ["community", "kind", "category", "issue", "q"];

export default async function OrganisationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, KEYS);
  const { rows, communities } = await withUser(user.id, async (db) => ({ rows: await listOrganisations(db, f), communities: await listCommunities(db) }));
  return (
    <>
      <h1>Organisations and groups</h1>
      <p className="lede">Candidate contributor directory. <strong>Presence does not mean participation, mandate or endorsement.</strong> Engagement notes are private. Groups and cohorts are not treated as single legal entities.</p>
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={f.q ?? ""} /></label>
        <label>Community<select name="community" defaultValue={f.community ?? ""}><option value="">All</option>{communities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>Entity kind<select name="kind" defaultValue={f.kind ?? ""}><option value="">All</option><option value="organisation">Specific organisation</option><option value="group">Group</option><option value="cohort">Cohort</option><option value="unreviewed">Unreviewed</option></select></label>
        <label>Category<input name="category" defaultValue={f.category ?? ""} /></label>
        <label>Issue ID<input name="issue" defaultValue={f.issue ?? ""} size={4} /></label>
        <button type="submit">Apply</button><Link href="/organisations">Reset</Link>
      </form>
      <div className="actions">
        <Link className="btn secondary" href="/organisations/roles">Stakeholder role map (110 suggested roles)</Link>
        <a className="btn secondary" href={`/export/organisations${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
        {canCreate(user) && <Link className="btn" href="/new/organisation">Add organisation</Link>}
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>ID</th><th>Name</th><th>Kind</th><th>Category</th><th>Communities</th><th className="num">Issues</th><th className="num">Exact role links</th><th>Engagement (private)</th></tr></thead>
        <tbody>{rows.map((o) => (
          <tr key={o.id}><td className="code">{o.code}</td><td><Link href={`/organisations/${o.code}`}>{o.name}</Link> {o.contains_personal_data && <span className="badge warn">personal data</span>}</td>
            <td><span className="badge">{o.entity_kind}</span></td><td className="small">{o.category}</td><td className="small">{(o.communities as string[]).join(", ")}</td>
            <td className="num">{o.issue_count}</td><td className="num">{o.role_count}</td><td className="small">{o.engagement_status}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
