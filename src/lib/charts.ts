/** Chart data. Same RLS-scoped queries as the rest of the app: charts only show what the viewer may read. */
import type { Db } from "./db";
import { listCommunities, listIssues } from "./queries";

export type ChartData = Awaited<ReturnType<typeof chartData>>;

export async function chartData(db: Db) {
  const [issues, communities, sub, extra, asOf] = await Promise.all([
    listIssues(db, {}),
    listCommunities(db),
    db.query<{ readiness: string; community_code: string; n: number }>(
      `select s.readiness, c.code as community_code, count(*)::int as n from app.sub_issues s
       join app.issues i on i.id = s.parent_issue_id join app.communities c on c.id = i.lead_community_id group by 1, 2`),
    db.query<{ code: string; precedents: number; actions: number }>(
      `select i.code,
         (select count(*) from app.precedent_issue_links l where l.issue_id = i.id)::int as precedents,
         (select count(*) from app.investigation_actions a where a.issue_id = i.id and a.status in ('open','in_progress'))::int as actions
       from app.issues i`),
    db.query<{ as_of: Date | null }>(`select max(updated_at) as as_of from app.records`),
  ]);
  const subs = await db.query<{ code: string; title: string; readiness: string; maturity: string; regulatory_status: string; parent: string }>(
    `select s.code, s.title, s.readiness, s.maturity, s.regulatory_status, i.code as parent from app.sub_issues s join app.issues i on i.id = s.parent_issue_id order by s.code`);
  const ex = new Map(extra.rows.map((r) => [r.code, r]));
  return {
    issues: issues.map((i) => ({
      code: i.code as string, title: i.title as string, community: i.community as string, communityCode: i.community_code as string,
      readiness: i.readiness as string, impact: i.impact as number | null, effort: i.effort as number | null,
      subs: i.sub_count as number, sources: i.source_count as number, solutions: i.solution_count as number,
      pilots: i.pilot_count as number, evidence: i.evidence_count as number,
      precedents: ex.get(i.code)?.precedents ?? 0, actions: ex.get(i.code)?.actions ?? 0,
    })),
    communities: communities.map((c) => ({ code: c.code as string, name: c.name as string })),
    subReadiness: sub.rows,
    subs: subs.rows,
    asOf: asOf.rows[0]?.as_of ?? null,
  };
}
