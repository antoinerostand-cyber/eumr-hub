import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { Empty, Flash, fmtDate, Text, VBadge, type SP } from "@/components/ui";
import { RecordPanel } from "@/components/forms";

export default async function SourcePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const s = (await db.query("select * from app.sources where code = $1", [code])).rows[0];
    if (!s) return null;
    const q = async (sql: string) => (await db.query(sql, [s.id])).rows;
    const [issues, subs, sols, ev] = await Promise.all([
      q(`select l.locator, i.code, i.title from app.issue_sources l join app.issues i on i.id = l.issue_id where l.source_id = $1 order by i.code`),
      q(`select l.locator, si.code, si.title from app.sub_issue_sources l join app.sub_issues si on si.id = l.sub_issue_id where l.source_id = $1 order by si.code`),
      q(`select so.code, so.title from app.solution_sources l join app.solutions so on so.id = l.solution_id where l.source_id = $1`),
      q(`select l.locator, e.code, e.claim from app.evidence_sources l join app.evidence_items e on e.id = l.evidence_id where l.source_id = $1`),
    ]);
    return { s, issues, subs, sols, ev, meta: await recordMeta(db, s.id), v: await loadVocab(db) };
  });
  if (!data) notFound();
  const { s, v, meta } = data;
  const url = safeUrl(s.uri);
  return (
    <>
      <p className="small"><Link href="/evidence">Evidence</Link></p>
      <h1><span className="code">{s.code}</span> {s.title}</h1>
      <Flash sp={sp} />
      {Number(meta?.my_level) >= 2 && <div className="actions"><Link className="btn" href={`/edit/source/${s.id}`}>Edit</Link></div>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>URL / reference</dt><dd>{url ? <a href={url} target="_blank" rel="noopener noreferrer nofollow">{url}</a> : <Text>{s.reference_note}</Text>}</dd>
            <dt>Public source</dt><dd>{s.is_public_source ? "Yes" : <span className="badge warn">Not public – do not distribute</span>}</dd>
            <dt>Redistribution rights</dt><dd>{s.redistribution_rights.replaceAll("_", " ")} <span className="small muted">(no redistribution right is assumed)</span></dd>
            <dt>Publication date / edition</dt><dd>{s.edition_text} {s.publication_date && <span className="small muted">(structured: {fmtDate(s.publication_date)}, precision {s.publication_date_precision})</span>}</dd>
            <dt>Evidence type</dt><dd>{s.source_type}</dd>
            <dt>Authors / publisher</dt><dd><Text>{s.authors_publisher}</Text></dd>
            <dt>Scope and limitations</dt><dd><Text>{s.limitations}</Text></dd>
            <dt>Review state</dt><dd><VBadge v={v} vocab="source_review" code={s.review_state} /> · link: {s.link_status}</dd>
          </dl>
          <h2>Referenced by</h2>
          <h3>Issues</h3>{data.issues.length ? <ul>{data.issues.map((x) => <li key={x.code}><Link href={`/issues/${x.code}`}>#{x.code} {x.title}</Link> {x.locator && <span className="small muted">{x.locator}</span>}</li>)}</ul> : <Empty>None.</Empty>}
          <h3>Sub-issues</h3>{data.subs.length ? <ul className="small">{data.subs.map((x) => <li key={x.code}><Link href={`/sub-issues/${x.code}`}>{x.code}</Link> {x.title}</li>)}</ul> : <Empty>None.</Empty>}
          <h3>Solutions</h3>{data.sols.length ? <ul>{data.sols.map((x) => <li key={x.code}><Link href={`/solutions/${x.code}`}>{x.code}</Link> {x.title}</li>)}</ul> : <Empty>None.</Empty>}
          <h3>Evidence items</h3>{data.ev.length ? <ul>{data.ev.map((x) => <li key={x.code}><Link href={`/evidence/items/${x.code}`}>{x.code}</Link> {x.claim} {x.locator}</li>)}</ul> : <Empty>None.</Empty>}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={`/evidence/sources/${s.code}`} /></div>
      </div>
    </>
  );
}
