import Link from "next/link";
import { Fragment } from "react";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { label, loadVocab } from "@/lib/vocab";
import { qs, type SP } from "@/components/ui";

export default async function RolesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const role = typeof sp.role === "string" ? sp.role : "";
  const issue = typeof sp.issue === "string" ? sp.issue : "";
  const { rows, v } = await withUser(user.id, async (db) => ({
    rows: (await db.query(`select a.id, a.role, a.candidate_text, a.engagement_status, a.contribution, i.code as issue_code, i.title as issue_title,
        coalesce((select json_agg(json_build_object('code', o.code, 'name', o.name)) from app.stakeholder_assignment_organisations m join app.organisations o on o.id = m.organisation_id where m.assignment_id = a.id), '[]') as orgs
      from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id
      where ($1 = '' or a.role = $1) and ($2 = '' or i.code = $2)
      order by i.code, (select sort_order from app.vocab_terms t where t.vocab='stakeholder_role' and t.code=a.role)`, [role, issue])).rows,
    v: await loadVocab(db),
  }));
  return (
    <>
      <p className="small"><Link href="/organisations">Organisations</Link></p>
      <h1>Stakeholder role map</h1>
      <p className="lede">Five perspectives per issue: problem owner, solution provider, operational user, independent evaluator, decision authority. Suggested targets only; original strings preserved. Provider claims are not independent assurance.</p>
      <form className="filters" method="get">
        <label>Role<select name="role" defaultValue={role}><option value="">All</option>{(v.get("stakeholder_role") ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label>Issue ID<input name="issue" defaultValue={issue} size={4} /></label>
        <button type="submit">Apply</button>
        <a className="btn secondary" href={`/export/roles${qs({ role, issue, format: "xlsx" })}`}>Export XLSX</a>
      </form>
      <p className="small muted">{rows.length} role mappings shown.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Issue</th><th>Role</th><th>Candidate organisations / groups</th><th>Linked entries</th><th>Engagement</th><th>Contribution / question</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td><Link href={`/issues/${r.issue_code}`}>#{r.issue_code}</Link></td><td>{label(v, "stakeholder_role", r.role)}</td><td>{r.candidate_text}</td>
            <td className="small">{(r.orgs as { code: string; name: string }[]).map((o, k) => <Fragment key={o.code}>{k > 0 && ", "}<Link href={`/organisations/${o.code}`}>{o.name}</Link></Fragment>)}</td>
            <td className="small">{r.engagement_status}</td><td className="small">{r.contribution}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
