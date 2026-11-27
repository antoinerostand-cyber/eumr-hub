import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listCommunities, listIssues } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Readiness } from "@/components/ui";

export default async function CommunitiesPage() {
  const user = await requireUser();
  const { communities, issues, v } = await withUser(user.id, async (db) => ({ communities: await listCommunities(db), issues: await listIssues(db, {}), v: await loadVocab(db) }));
  return (
    <>
      <h1>Professional communities</h1>
      <p className="lede">Each issue has one lead community and may have contributing communities. Community membership is not permission to see restricted records.</p>
      <div className="grid2">
        {communities.map((c) => (
          <div className="card" key={c.code}>
            <h3><Link href={`/communities/${c.code}`}>{c.name}</Link></h3>
            <p className="small muted">{c.issue_count} lead issues</p>
            <ul className="small">{issues.filter((i) => i.community_code === c.code).map((i) => <li key={i.code}><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link> <Readiness v={v} code={i.readiness} approval={i.readiness_approval} /></li>)}</ul>
          </div>
        ))}
      </div>
    </>
  );
}
