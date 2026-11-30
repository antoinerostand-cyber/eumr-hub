import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { caseDetail, CASE_STATUS, EVIDENCE, EVIDENCE_CLASS, lbl, STATUS } from "@/lib/acts";
import { recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { RecordPanel } from "@/components/forms";
import { Empty, Flash, fmtDate, Text, type SP } from "@/components/ui";

export default async function CasePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const c = await caseDetail(db, code);
    if (!c) return null;
    await switchWorkspace(db, c.workspace);
    return { c, meta: await recordMeta(db, c.id), v: await loadVocab(db) };
  });
  if (!data) notFound();
  const { c, meta } = data;
  return (
    <>
      <p className="small"><Link href="/acts">Commission acts</Link> / cases</p>
      <h1><span className="code">{c.code}</span> {c.title}</h1>
      <Flash sp={sp} />
      {Number(meta?.my_level) >= 2 && <p><Link className="btn secondary" href={`/edit/case/${c.id}`}>Edit case</Link></p>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Status</dt><dd><strong>{lbl(CASE_STATUS, c.status)}</strong></dd>
            <dt>Question to the Commission</dt><dd><Text>{c.question_to_commission}</Text></dd>
            {c.description && <><dt>Description</dt><dd><Text>{c.description}</Text></dd></>}
            <dt>Unfavourable result / data access</dt><dd><Text>{c.unfavourable_outcome}</Text>{c.data_access && <div><Text>{c.data_access}</Text></div>}</dd>
            {c.notes && <><dt>Notes</dt><dd><Text>{c.notes}</Text></dd></>}
          </dl>
          <h2>Instruments this case tests</h2>
          {c.instruments.length ? (
            <ul>{c.instruments.map((i: { link_id: string; code: string; title: string; status: string; due_date: string | null; evidence_state: string; note: string | null }) => (
              <li key={i.link_id}><Link href={`/acts/${i.code}`}>{i.code} {i.title}</Link> <span className="small muted">({lbl(STATUS, i.status)}{i.due_date ? `, due ${fmtDate(i.due_date)}` : ""})</span>{" "}
                <span className={`badge ${EVIDENCE_CLASS[i.evidence_state] ?? ""}`}>{lbl(EVIDENCE, i.evidence_state)}</span> <span className="small">{i.note}</span></li>
            ))}</ul>
          ) : <Empty>Not linked to an instrument yet (link it from the instrument page).</Empty>}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={data.v} returnTo={`/acts/cases/${c.code}`} /></div>
      </div>
    </>
  );
}
