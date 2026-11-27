import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listIssues } from "@/lib/queries";

export default async function ImpactEffort() {
  const user = await requireUser();
  const issues = await withUser(user.id, (db) => listIssues(db, {}));
  const missing = issues.filter((i) => i.impact == null || i.effort == null);
  return (
    <>
      <p className="small"><Link href="/issues">Issues</Link></p>
      <h1>Impact–effort matrix (exploratory)</h1>
      <p className="notice">Exploratory view of the workbook’s ordinal 1–4 values. Scale definitions are not yet confirmed; this is a prioritisation input, not a score, and is independent of readiness.</p>
      <div className="table-wrap"><table className="matrix">
        <caption className="small">Rows: impact (4 = highest). Columns: effort (1 = lowest).</caption>
        <thead><tr><th>Impact \ Effort</th>{[1, 2, 3, 4].map((e) => <th key={e}>Effort {e}</th>)}</tr></thead>
        <tbody>{[4, 3, 2, 1].map((imp) => (
          <tr key={imp}><th>Impact {imp}</th>{[1, 2, 3, 4].map((e) => (
            <td key={e} style={{ textAlign: "left", minWidth: 150 }}>{issues.filter((i) => i.impact === imp && i.effort === e).map((i) => <div key={i.code}><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link></div>)}</td>
          ))}</tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Missing impact or effort: {missing.length ? missing.map((i) => `#${i.code}`).join(", ") : "none"}.</p>
    </>
  );
}
