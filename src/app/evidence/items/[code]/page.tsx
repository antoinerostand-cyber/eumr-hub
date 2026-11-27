import Link from "next/link";
import { notFound } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Flash, Text, VList, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";

const STANCE: [string, string][] = [["context", "Context"], ["supports", "Supports"], ["contradicts", "Contradicts"]];

export default async function EvidenceItemPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const e = (await db.query("select * from app.evidence_items where code = $1", [code])).rows[0];
    if (!e) return null;
    const links = (await db.query(`select l.id as link_id, l.stance, l.note,
        coalesce('#' || i.code || ' ' || i.title, si.code || ' ' || si.title, so.code || ' ' || so.title, p.code || ' ' || p.title, r.code || ' ' || r.jurisdiction) as target,
        coalesce('/issues/' || i.code, '/sub-issues/' || si.code, '/solutions/' || so.code, '/pilots/' || p.code, '/regulations/' || r.code) as href,
        case when i.id is not null then 'evidence_issue' when si.id is not null then 'evidence_sub_issue' when so.id is not null then 'evidence_solution' when p.id is not null then 'evidence_pilot' else 'evidence_precedent' end as kind
      from app.evidence_links l left join app.issues i on i.id = l.issue_id left join app.sub_issues si on si.id = l.sub_issue_id
      left join app.solutions so on so.id = l.solution_id left join app.pilots p on p.id = l.pilot_id left join app.regulatory_precedents r on r.id = l.precedent_id
      where l.evidence_id = $1 order by target`, [e.id])).rows;
    const sources = (await db.query(`select l.id as link_id, l.locator, s.code, s.title from app.evidence_sources l join app.sources s on s.id = l.source_id where l.evidence_id = $1`, [e.id])).rows;
    const [issues, solutions, srcs] = await Promise.all([options(db, "issue"), options(db, "solution"), options(db, "source")]);
    return { e, links, sources, meta: await recordMeta(db, e.id), v: await loadVocab(db), issues, solutions, srcs };
  });
  if (!data) notFound();
  const { e, v, meta } = data;
  const here = `/evidence/items/${e.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  return (
    <>
      <p className="small"><Link href="/evidence?tab=items">Evidence items</Link></p>
      <h1><span className="code">{e.code}</span> Evidence item</h1>
      <Flash sp={sp} />
      {canEdit && <div className="actions"><Link className="btn" href={`/edit/evidence/${e.id}`}>Edit</Link></div>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Claim / observation</dt><dd><Text>{e.claim}</Text></dd>
            <dt>Summary / excerpt</dt><dd><Text>{e.summary}</Text></dd>
            <dt>Locator</dt><dd><Text>{e.locator}</Text></dd>
            <dt>Provenance</dt><dd>{e.provenance} · independence: {e.independent_status.replaceAll("_", " ")}</dd>
            <dt>Evidence type</dt><dd><VList v={v} vocab="evidence_quality" codes={e.evidence_quality} /></dd>
            <dt>Scope</dt><dd><Text>{e.scope}</Text> <VList v={v} vocab="product" codes={e.products} /> {e.jurisdictions?.join(", ")}</dd>
            <dt>Limitations</dt><dd><Text>{e.limitations}</Text></dd>
            <dt>Sample / uncertainty</dt><dd><Text>{e.sample_uncertainty}</Text></dd>
          </dl>
          <h2>Linked records</h2>
          {data.links.length ? <ul>{data.links.map((l) => <li key={l.link_id}><span className="badge">{l.stance}</span> <Link href={l.href}>{l.target}</Link> {canEdit && <Unlink kind={l.kind} id={l.link_id} returnTo={here} />}</li>)}</ul> : <Empty>Not linked.</Empty>}
          {canCreate(user) && <LinkForm kind="evidence_issue" a={e.id} options={data.issues} returnTo={here} label="Link to an issue" extras={[{ name: "stance", label: "Stance", options: STANCE }, { name: "note", label: "Note" }]} />}
          {canCreate(user) && <LinkForm kind="evidence_solution" a={e.id} options={data.solutions} returnTo={here} label="Link to a solution" extras={[{ name: "stance", label: "Stance", options: STANCE }]} />}
          <h2>Sources</h2>
          {data.sources.length ? <ul>{data.sources.map((s) => <li key={s.link_id}><Link href={`/evidence/sources/${s.code}`}>{s.code}</Link> {s.title} {s.locator && <span className="small">({s.locator})</span>} {canEdit && <Unlink kind="evidence_source" id={s.link_id} returnTo={here} />}</li>)}</ul> : <Empty>No source linked.</Empty>}
          {canCreate(user) && <LinkForm kind="evidence_source" a={e.id} options={data.srcs} returnTo={here} label="Add source" extras={[{ name: "locator", label: "Exact locator" }]} />}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
    </>
  );
}
