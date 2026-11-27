import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listActions, listIssues, listOrganisations } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Readiness } from "@/components/ui";

export default async function CommunityPage({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireUser();
  const { code } = await params;
  const data = await withUser(user.id, async (db) => {
    const c = (await db.query("select * from app.communities where code = $1", [code])).rows[0];
    if (!c) return null;
    const issues = await listIssues(db, { community: code });
    const related = (await db.query(`select distinct i.code, i.title, c2.name as community, l.relationship from app.issue_links l
        join app.issues a on a.id = l.from_issue_id join app.issues b on b.id = l.to_issue_id
        join app.issues i on i.id = case when a.lead_community_id = $1 then b.id else a.id end
        join app.communities c2 on c2.id = i.lead_community_id
        where (a.lead_community_id = $1) <> (b.lead_community_id = $1) order by i.code`, [c.id])).rows;
    return { c, issues, related, orgs: await listOrganisations(db, { community: code }), actions: await listActions(db, { community: code, status: "open,in_progress" }), v: await loadVocab(db) };
  });
  if (!data) notFound();
  const { c, issues, v } = data;
  return (
    <>
      <p className="small"><Link href="/communities">Communities</Link></p>
      <h1>{c.name}</h1>
      <p className="lede">{c.description ?? "Community description not yet written."} Coordinators: {c.coordinators ?? <span className="unknown">not yet appointed</span>}</p>
      <h2>Lead issues ({issues.length})</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>ID</th><th>Issue</th><th>Readiness</th><th>Outstanding question (what remains unproven)</th><th>Next test</th></tr></thead>
        <tbody>{issues.map((i) => <tr key={i.code}><td className="code"><Link href={`/issues/${i.code}`}>{i.code}</Link></td><td>{i.title}</td><td><Readiness v={v} code={i.readiness} approval={i.readiness_approval} /></td><td className="small">{i.unproven}</td><td className="small">{i.next_test}</td></tr>)}</tbody>
      </table></div>
      <h2>Interfaces with other communities</h2>
      {data.related.length ? <ul>{data.related.map((r) => <li key={r.code}><Link href={`/issues/${r.code}`}>#{r.code} {r.title}</Link> <span className="small muted">({r.community}, {r.relationship})</span></li>)}</ul> : <Empty>None recorded.</Empty>}
      <h2>Relevant organisations ({data.orgs.length})</h2>
      <p className="small muted">Candidate directory entries; presence does not mean participation or endorsement.</p>
      <ul className="small">{data.orgs.map((o) => <li key={o.code}><Link href={`/organisations/${o.code}`}>{o.name}</Link> <span className="muted">– {o.category}</span></li>)}</ul>
      <h2>Open actions</h2>
      {data.actions.length ? <ul>{data.actions.map((a) => <li key={a.code}>{a.code} {a.question}</li>)}</ul> : <Empty>No open actions assigned to this community.</Empty>}
    </>
  );
}
