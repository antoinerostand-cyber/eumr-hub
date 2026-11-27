import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listActions, listIssues } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, filtersFrom, Flash, fmtDate, qs, Readiness, type SP } from "@/components/ui";

export default async function ActionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, ["status", "issue", "community"]);
  const { rows, issues, v } = await withUser(user.id, async (db) => ({ rows: await listActions(db, f), issues: await listIssues(db, {}), v: await loadVocab(db) }));
  return (
    <>
      <h1>Investigation actions</h1>
      <p className="lede">Open investigations, ownership and next validation tests. Suggested evidence holders are roles or organisations, never invented contacts.</p>
      <Flash sp={sp} />
      <form className="filters" method="get">
        <label>Status<select name="status" defaultValue={f.status ?? ""}><option value="">All</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option><option value="dropped">Dropped</option></select></label>
        <label>Issue ID<input name="issue" defaultValue={f.issue ?? ""} size={4} /></label>
        <button type="submit">Apply</button>
        <a className="btn secondary" href={`/export/actions${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
        {canCreate(user) && <Link className="btn" href="/new/action">New action</Link>}
      </form>
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Issue</th><th>Question</th><th>Proposed test</th><th>Assigned</th><th>Evidence holder</th><th>Priority</th><th>Status</th><th>Due</th><th></th></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.id}><td className="code">{a.code}</td><td>{a.issue_code ? <Link href={`/issues/${a.issue_code}`}>#{a.issue_code}</Link> : "—"}</td><td>{a.question}</td><td className="small">{a.proposed_test}</td>
              <td className="small">{a.assignee ?? a.community ?? <span className="unknown">unassigned</span>}</td><td className="small">{a.evidence_holder}</td><td>{a.priority}</td><td>{a.status}</td><td>{a.due_date ? fmtDate(a.due_date) : ""}</td>
              <td><Link className="small" href={`/edit/action/${a.id}`}>edit</Link></td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No actions match.</Empty>}
      <h2>Next validation tests recorded on issues</h2>
      <p className="small muted">From the issue register; convert into an action to assign ownership.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Issue</th><th>Readiness</th><th>Next evidence / validation test</th><th></th></tr></thead>
        <tbody>{issues.map((i) => <tr key={i.code}><td><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link></td><td><Readiness v={v} code={i.readiness} approval={i.readiness_approval} /></td><td className="small">{i.next_test}</td>
          <td>{canCreate(user) && <Link className="small" href={`/new/action?issue=${i.code}`}>create action</Link>}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
