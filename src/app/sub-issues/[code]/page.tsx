import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Flash, Readiness, Text, VBadge, VList, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";

export default async function SubIssuePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    // version-aware: /sub-issues/<code> is the historical (v02) identifier; active questions live at /questions/<code>
    const s = (await db.query(`select s.*, i.code as parent_code, i.title as parent_title, app.active_taxonomy() as active_version,
        (select json_agg(json_build_object('code', a.code, 'title', a.title)) from app.sub_issue_lineage l join app.sub_issues a on a.id = l.active_sub_issue_id where l.legacy_sub_issue_id = s.id) as successors
      from app.sub_issues s join app.issues i on i.id = s.parent_issue_id where s.code = $1 and s.taxonomy_version = 'v02'`, [code])).rows[0];
    if (!s) {
      const active = (await db.query(`select 1 from app.sub_issues where code = $1 and taxonomy_version = app.active_taxonomy()`, [code])).rowCount;
      return active ? { goActive: true as const } : null;
    }
    const sources = (await db.query(`select l.id as link_id, l.locator, src.code, src.title from app.sub_issue_sources l join app.sources src on src.id = l.source_id where l.sub_issue_id = $1 order by length(src.code), src.code`, [s.id])).rows;
    const solutions = (await db.query(`select l.id as link_id, l.coverage, so.code, so.title from app.solution_issue_links l join app.solutions so on so.id = l.solution_id where l.sub_issue_id = $1`, [s.id])).rows;
    const evidence = (await db.query(`select l.id as link_id, l.stance, e.code, e.claim from app.evidence_links l join app.evidence_items e on e.id = l.evidence_id where l.sub_issue_id = $1`, [s.id])).rows;
    return { s, sources, solutions, evidence, meta: await recordMeta(db, s.id), v: await loadVocab(db), srcOpts: await options(db, "source") };
  });
  if (!data) notFound();
  if ("goActive" in data) redirect(`/questions/${code}`);
  const { s, v, meta } = data;
  const here = `/sub-issues/${s.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  return (
    <>
      <p className="small"><Link href={`/issues/${s.parent_code}`}>#{s.parent_code} {s.parent_title}</Link></p>
      <h1><span className="code">{s.code}</span> {s.title}</h1>
      {s.active_version !== "v02" && (
        <p className="notice">Historical question — taxonomy v02, 27 Nov baseline. {s.successors?.length
          ? <>It is now part of active question {(s.successors as { code: string; title: string }[]).map((x) => <Link key={x.code} href={`/questions/${x.code}`}><strong>{x.code}</strong> {x.title}</Link>)}. Its evidence, links and history are kept here and shown on the active question.</>
          : <>It has not been mapped to an active question.</>}</p>
      )}
      <Flash sp={sp} />
      {canEdit && <div className="actions"><Link className="btn" href={`/edit/sub_issue/${s.id}`}>Edit sub-issue</Link></div>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Validation test / success criterion</dt><dd><Text>{s.success_criterion}</Text></dd>
            <dt>Readiness</dt><dd><Readiness v={v} code={s.readiness} /></dd>
            <dt>Solution maturity</dt><dd><VBadge v={v} vocab="maturity" code={s.maturity} /></dd>
            <dt>Evidence quality</dt><dd><VList v={v} vocab="evidence_quality" codes={s.evidence_quality} /></dd>
            <dt>Regulatory status</dt><dd><VBadge v={v} vocab="regulatory_status" code={s.regulatory_status} /></dd>
            <dt>Potential contributors</dt><dd><Text>{s.potential_contributors}</Text> <span className="small muted">(suggested, not confirmed)</span></dd>
            <dt>Assessment basis / limits</dt><dd><Text>{s.assessment_basis}</Text></dd>
            <dt>Proposed next action</dt><dd><Text>{s.proposed_next_action}</Text></dd>
          </dl>
          <h2>Context sources</h2>
          {data.sources.length ? <ul>{data.sources.map((x) => <li key={x.link_id}><Link href={`/evidence/sources/${x.code}`}>{x.code}</Link> {x.title} {canEdit && <Unlink kind="sub_issue_source" id={x.link_id} returnTo={here} />}</li>)}</ul> : <Empty>None.</Empty>}
          {canCreate(user) && <LinkForm kind="sub_issue_source" a={s.id} options={data.srcOpts} returnTo={here} label="Cite a source" extras={[{ name: "locator", label: "Locator" }]} />}
          <h2>Solutions linked at sub-issue level</h2>
          {data.solutions.length ? <ul>{data.solutions.map((x) => <li key={x.link_id}><Link href={`/solutions/${x.code}`}>{x.code}</Link> {x.title} ({x.coverage})</li>)}</ul> : <Empty>None linked specifically (parent-issue tags do not imply sub-issue coverage).</Empty>}
          <h2>Evidence</h2>
          {data.evidence.length ? <ul>{data.evidence.map((x) => <li key={x.link_id}><Link href={`/evidence/items/${x.code}`}>{x.code}</Link> [{x.stance}] {x.claim}</li>)}</ul> : <Empty>None.</Empty>}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
    </>
  );
}
