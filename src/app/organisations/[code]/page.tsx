import Link from "next/link";
import { notFound } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { options, recordMeta } from "@/lib/queries";
import { label, loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { Empty, Flash, Readiness, Text, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";

export default async function OrgPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const o = (await db.query("select * from app.organisations where code = $1", [code])).rows[0];
    if (!o) return null;
    const q = async (sql: string) => (await db.query(sql, [o.id])).rows;
    const [communities, issues, roles, solutions] = await Promise.all([
      q(`select l.id as link_id, c.code, c.name from app.organisation_communities l join app.communities c on c.id = l.community_id where l.organisation_id = $1 order by c.name`),
      q(`select l.id as link_id, i.code, i.title, i.readiness from app.organisation_issues l join app.issues i on i.id = l.issue_id where l.organisation_id = $1 order by i.code`),
      q(`select m.id as link_id, m.match_basis, m.matched_text, a.role, a.contribution, i.code as issue_code from app.stakeholder_assignment_organisations m join app.stakeholder_assignments a on a.id = m.assignment_id
          left join app.issues i on i.id = a.issue_id where m.organisation_id = $1 order by i.code`),
      q(`select l.id as link_id, l.role, s.code, s.title from app.solution_organisations l join app.solutions s on s.id = l.solution_id where l.organisation_id = $1`),
    ]);
    return { o, communities, issues, roles, solutions, meta: await recordMeta(db, o.id), v: await loadVocab(db), issueOpts: await options(db, "issue"), commOpts: await options(db, "community") };
  });
  if (!data) notFound();
  const { o, v, meta } = data;
  const here = `/organisations/${o.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  return (
    <>
      <p className="small"><Link href="/organisations">Organisations</Link></p>
      <h1>{o.name} <span className="badge">{o.entity_kind}</span></h1>
      <p className="lede">{o.category} · Directory listing only; no participation or endorsement implied. Public attribution: {o.public_attribution_permission ? "permitted" : "not permitted"}.</p>
      <Flash sp={sp} />
      <div className="actions">
        {canEdit && <Link className="btn" href={`/edit/organisation/${o.id}`}>Edit / correct profile</Link>}
        <Link className="btn secondary" href={`/reports/organisation/${o.code}`}>Meeting brief</Link>
      </div>
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Confirmed public link</dt><dd>{safeUrl(o.website) ? <a href={safeUrl(o.website)!} rel="noopener noreferrer nofollow" target="_blank">{o.website}</a> : <span className="unknown">none confirmed</span>}</dd>
            <dt>Geography</dt><dd><Text>{o.geography}</Text></dd>
            <dt>Engagement status <span className="badge restricted">private</span></dt><dd><Text>{o.engagement_status}</Text></dd>
            <dt>Potential contribution <span className="badge restricted">private</span></dt><dd><Text>{o.potential_contribution}</Text></dd>
            <dt>Workbook communities / issue IDs</dt><dd className="small">{o.communities_raw} · {o.issue_ids_raw}</dd>
          </dl>
          <h2>Communities</h2>
          <div>{data.communities.map((c) => <span key={c.link_id} className="badge" style={{ marginRight: 4 }}>{c.name} {canEdit && <Unlink kind="org_community" id={c.link_id} returnTo={here} />}</span>)}</div>
          {canCreate(user) && <LinkForm kind="org_community" a={o.id} options={data.commOpts} returnTo={here} label="Add community" />}
          <h2>Relevant issues ({data.issues.length})</h2>
          <ul className="small">{data.issues.map((i) => <li key={i.link_id}><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link> <Readiness v={v} code={i.readiness} /> {canEdit && <Unlink kind="org_issue" id={i.link_id} returnTo={here} />}</li>)}</ul>
          {canCreate(user) && <LinkForm kind="org_issue" a={o.id} options={data.issueOpts} returnTo={here} label="Add issue" />}
          <h2>Role mapping (exact matches / curator links)</h2>
          {data.roles.length ? <ul className="small">{data.roles.map((r) => <li key={r.link_id}>#{r.issue_code} {label(v, "stakeholder_role", r.role)} <span className="muted">({r.match_basis}: “{r.matched_text}”)</span> — {r.contribution}</li>)}</ul> : <Empty>No role row names this entry exactly. Ambiguous names are listed in the import log for curator decision.</Empty>}
          <h2>Solutions</h2>
          {data.solutions.length ? <ul>{data.solutions.map((s) => <li key={s.link_id}><Link href={`/solutions/${s.code}`}>{s.code} {s.title}</Link> ({s.role})</li>)}</ul> : <Empty>None linked.</Empty>}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
    </>
  );
}
