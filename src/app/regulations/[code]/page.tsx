import Link from "next/link";
import { notFound } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Flash, fmtDate, Text, VBadge, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";

export default async function PrecedentPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const p = (await db.query("select * from app.regulatory_precedents where code = $1", [code])).rows[0];
    if (!p) return null;
    const issues = (await db.query(`select l.id as link_id, l.rationale, i.code, i.title from app.precedent_issue_links l join app.issues i on i.id = l.issue_id where l.precedent_id = $1 order by i.code`, [p.id])).rows;
    const sources = (await db.query(`select l.id as link_id, l.locator, s.code, s.title from app.precedent_sources l join app.sources s on s.id = l.source_id where l.precedent_id = $1`, [p.id])).rows;
    return { p, issues, sources, meta: await recordMeta(db, p.id), v: await loadVocab(db), issueOpts: await options(db, "issue"), srcOpts: await options(db, "source") };
  });
  if (!data) notFound();
  const { p, v, meta } = data;
  const here = `/regulations/${p.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  return (
    <>
      <p className="small"><Link href="/regulations">Regulatory benchmark</Link></p>
      <h1><span className="code">{p.code}</span> {p.jurisdiction} {p.record_kind === "research_lead" ? <span className="badge lead">research lead – unverified</span> : <span className="badge internal">documented</span>}</h1>
      <Flash sp={sp} />
      {p.record_kind === "research_lead" && <p className="notice">This is a starter research lead. It is not a completed precedent: exact rules, legal status, implementation evidence and EUMR transferability have not been documented.</p>}
      {canEdit && <div className="actions"><Link className="btn" href={`/edit/precedent/${p.id}`}>Edit</Link></div>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Instrument</dt><dd><Text>{p.instrument}</Text></dd>
            <dt>Exact provision</dt><dd><Text>{p.provision}</Text></dd>
            <dt>Instrument status</dt><dd><VBadge v={v} vocab="instrument_status" code={p.instrument_status} /></dd>
            <dt>Effective / applicable</dt><dd>{p.effective_date ? fmtDate(p.effective_date) : <span className="unknown">unknown</span>} / {p.applicability_date ? fmtDate(p.applicability_date) : <span className="unknown">unknown</span>} <span className="small">{p.dates_note}</span></dd>
            <dt>Mechanism</dt><dd><Text>{p.mechanism}</Text></dd>
            <dt>Implementation results</dt><dd><Text>{p.implementation_results}</Text></dd>
            <dt>Enforcement</dt><dd><Text>{p.enforcement}</Text></dd>
            <dt>EUMR transferability</dt><dd><Text>{p.transferability}</Text></dd>
            <dt>Limits</dt><dd><Text>{p.limits}</Text></dd>
            <dt>Provenance</dt><dd><Text>{p.provenance_note}</Text></dd>
          </dl>
          <h2>Linked issues</h2>
          {data.issues.length ? <ul className="small">{data.issues.map((i) => <li key={i.link_id}><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link> <span className="muted">{i.rationale}</span> {canEdit && <Unlink kind="precedent_issue" id={i.link_id} returnTo={here} />}</li>)}</ul> : <Empty>None.</Empty>}
          {canCreate(user) && <LinkForm kind="precedent_issue" a={p.id} options={data.issueOpts} returnTo={here} label="Link an issue" extras={[{ name: "rationale", label: "Rationale" }]} />}
          <h2>Sources</h2>
          {data.sources.length ? <ul>{data.sources.map((s) => <li key={s.link_id}><Link href={`/evidence/sources/${s.code}`}>{s.code}</Link> {s.title} {s.locator}</li>)}</ul> : <Empty>No source yet — required before this can be a documented precedent.</Empty>}
          {canCreate(user) && <LinkForm kind="precedent_source" a={p.id} options={data.srcOpts} returnTo={here} label="Cite a source" extras={[{ name: "locator", label: "Exact provision / page" }]} />}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
    </>
  );
}
