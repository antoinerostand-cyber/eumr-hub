import Link from "next/link";
import { isCommittee, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { loadVocab, label } from "@/lib/vocab";
import { Access, Empty, fmtDate } from "@/components/ui";

export default async function ReviewPage() {
  const user = await requireUser();
  const { challenges, queue, v } = await withUser(user.id, async (db) => ({
    challenges: (await db.query(`select c.*, r.review_status, r.created_at, r.access_level, u.display_name as raised_by,
        coalesce('/issues/' || i.code, '/sub-issues/' || si.code, '/solutions/' || so.code, '/pilots/' || p.code) as href,
        coalesce('#' || i.code, si.code, so.code, p.code) as target
      from app.challenges c join app.records r on r.id = c.id left join app.users u on u.id = r.created_by
      left join app.issues i on i.id = c.issue_id left join app.sub_issues si on si.id = c.sub_issue_id left join app.solutions so on so.id = c.solution_id left join app.pilots p on p.id = c.pilot_id
      order by (c.disposition = 'open') desc, r.created_at`)).rows,
    queue: (await db.query(`select r.id, r.record_type, r.review_status, r.access_level, r.updated_at, now() - r.updated_at as age
      from app.records r where r.review_status in ('submitted','triaged','in_review','changes_requested') and r.record_type <> 'challenges'
        and coalesce(r.import_key, '') not like 'links|%'
      order by r.updated_at limit 200`)).rows,
    v: await loadVocab(db),
  }));
  return (
    <>
      <h1>Review queue</h1>
      <p className="card"><strong>Proposals to validate</strong> (links between questions and solutions, pilots, evidence, sources or deadlines; new solution records): <Link href="/review/proposals">open the validation screen →</Link></p>
      {isCommittee(user) && <p className="card"><strong>Change proposals</strong> (new wording or status suggested by contributors, decided each month): <Link href="/committee">open the committee page →</Link></p>}
      <p className="lede">Only records you are authorised to see appear here. Reviewer decisions (review status) are kept separate from contributor disclosure permissions and from publication. Challenges never overwrite an assessment; disagreement can be documented.</p>
      <h2>Challenges ({challenges.length})</h2>
      {challenges.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Target</th><th>Statement</th><th>Raised by</th><th>Raised</th><th>Disposition</th><th>Access</th><th></th></tr></thead>
          <tbody>{challenges.map((c) => (
            <tr key={c.id}><td className="code">{c.code}</td><td><Link href={c.href}>{c.target}</Link> {c.target_field && <span className="small">({c.target_field})</span>}</td><td>{c.statement}{c.conflict_declaration && <div className="small muted">Conflict: {c.conflict_declaration}</div>}</td>
              <td className="small">{c.raised_by}</td><td className="small">{fmtDate(c.created_at)}</td><td><span className="badge">{c.disposition.replaceAll("_", " ")}</span></td><td><Access level={c.access_level} /></td>
              <td><Link className="small" href={`/edit/challenge/${c.id}`}>respond</Link></td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No challenges.</Empty>}
      <h2>Records awaiting review ({queue.length})</h2>
      {queue.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Type</th><th>Status</th><th>Access</th><th>Last change</th><th></th></tr></thead>
          <tbody>{queue.map((r) => <tr key={r.id}><td>{r.record_type}</td><td>{label(v, "review_status", r.review_status)}</td><td><Access level={r.access_level} /></td><td>{fmtDate(r.updated_at)}</td><td><Link href={`/records/${r.id}/history`}>open</Link></td></tr>)}</tbody>
        </table></div>
      ) : <Empty>Nothing awaiting review. Seed records are drafts until reviewed.</Empty>}
    </>
  );
}
