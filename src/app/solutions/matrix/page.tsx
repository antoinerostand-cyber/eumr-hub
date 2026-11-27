import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { coverageMatrix, listCommunities } from "@/lib/queries";
import { label, loadVocab } from "@/lib/vocab";
import type { SP } from "@/components/ui";

export default async function Matrix({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const community = typeof sp.community === "string" && sp.community ? sp.community : undefined;
  const issue = typeof sp.issue === "string" && sp.issue ? sp.issue : undefined;
  const { m, v, communities } = await withUser(user.id, async (db) => ({ m: await coverageMatrix(db, community, issue), v: await loadVocab(db), communities: await listCommunities(db) }));
  const linkOf = (s: string, i: string) => m.links.find((l) => l.solution_id === s && l.issue_id === i);
  return (
    <>
      <p className="small"><Link href="/solutions">Solutions</Link></p>
      <h1>Issue × solution coverage matrix</h1>
      <p className="lede">Built from actual linked records only (not inferred capability). Cells show the reviewed coverage of each link; imported tags remain “Not assessed”. Empty means no accessible link.</p>
      <form className="filters" method="get">
        <label>Community<select name="community" defaultValue={community ?? ""}><option value="">All</option>{communities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>Issue ID<input name="issue" defaultValue={issue ?? ""} size={4} /></label>
        <button type="submit">Filter</button>
      </form>
      <div className="table-wrap"><table className="matrix">
        <thead><tr><th className="rowh">Issue</th>{m.solutions.map((s) => <th key={s.id} title={s.title}><Link href={`/solutions/${s.code}`}>{s.code.replace("SOL-", "")}</Link></th>)}</tr></thead>
        <tbody>{m.issues.map((i) => (
          <tr key={i.id}><th className="rowh" scope="row"><Link href={`/issues/${i.code}`}>#{i.code}</Link> <span className="small">{i.title}</span></th>
            {m.solutions.map((s) => {
              const l = linkOf(s.id, i.id);
              return <td key={s.id} className={l ? `cov-${l.coverage}` : ""}>{l ? <Link href={`/solutions/${s.code}`} title={`${s.code} → #${i.code}: ${label(v, "coverage", l.coverage)}`}>{l.coverage === "not_assessed" ? "•" : label(v, "coverage", l.coverage)[0]}</Link> : ""}</td>;
            })}</tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Legend: • tagged, coverage not assessed · D direct · P partial · C contextual. Column headers are SOL numbers.</p>
    </>
  );
}
