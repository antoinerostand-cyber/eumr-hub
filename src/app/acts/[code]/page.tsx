import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { DATE_STATUS, EVENT_KIND, EVIDENCE, EVIDENCE_CLASS, CASE_STATUS, instrumentDetail, KIND, lbl, SCOPE, STATUS, TEXT_STATUS } from "@/lib/acts";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";
import { Empty, Flash, fmtDate, Text, type SP } from "@/components/ui";
import { addInstrumentEvent } from "@/server/actions";
import { DeadlinesTable, type DeadlineRow } from "@/components/Deadlines";

export default async function ActPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const a = await instrumentDetail(db, code);
    if (!a) return null;
    await switchWorkspace(db, a.workspace);
    return { a, meta: await recordMeta(db, a.id), v: await loadVocab(db), qOpts: await options(db, "sub_issue"), cOpts: await options(db, "case") };
  });
  if (!data) notFound();
  const { a, meta } = data;
  const here = `/acts/${a.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  const url = a.official_url ? safeUrl(a.official_url) : null;
  return (
    <>
      <p className="small"><Link href="/acts">Commission acts</Link>{a.parent_code && <> / under <Link href={`/acts/${a.parent_code}`}>{a.parent_code} {a.parent_title}</Link></>}</p>
      <h1><span className="code">{a.code}</span> {a.title}</h1>
      <Flash sp={sp} />
      {canEdit && <p><Link className="btn secondary" href={`/edit/act/${a.id}`}>Edit instrument</Link></p>}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Text</dt><dd><strong>{lbl(TEXT_STATUS, a.text_status)}</strong></dd>
            <dt>Legal nature</dt><dd>{lbl(KIND, a.instrument_kind)}</dd>
            <dt>Article / legal basis</dt><dd><Text>{a.legal_basis}</Text>{a.version_text && <div className="small muted">Version: {a.version_text}</div>}</dd>
            <dt>Authority</dt><dd>{a.authority ?? <span className="unknown">not recorded</span>}</dd>
            <dt>Status</dt><dd>{lbl(STATUS, a.status)}</dd>
            <dt>Scope</dt><dd>{lbl(SCOPE, a.scope_kind)}{a.country ? ` — ${a.country}` : ""}</dd>
            <dt>Due / planned date</dt><dd>{a.due_date ? fmtDate(a.due_date) : <span className="unknown">not recorded</span>}</dd>
            <dt>Effective date</dt><dd>{a.effective_date ? fmtDate(a.effective_date) : <span className="unknown">not yet</span>}</dd>
            <dt>Official source</dt><dd>{url ? <a href={url} rel="noopener noreferrer" target="_blank">{a.official_url}</a> : <span className="unknown">none yet</span>}</dd>
            <dt>Decision expected</dt><dd><Text>{a.decision_expected}</Text></dd>
            {a.notes && <><dt>Notes</dt><dd><Text>{a.notes}</Text></dd></>}
          </dl>
          {a.children.length > 0 && <>
            <h2>Instruments provided for by this text</h2>
            <ul>{a.children.map((c: { code: string; title: string; status: string; due_date: string | null }) => <li key={c.code}><Link href={`/acts/${c.code}`}>{c.code} {c.title}</Link> <span className="small muted">— {lbl(STATUS, c.status)}{c.due_date ? `, due ${fmtDate(c.due_date)}` : ""}</span></li>)}</ul>
          </>}

          {a.deadlines.length > 0 && <>
            <h2>Deadlines set by this text</h2>
            <p className="small muted">As written in the text. {a.text_status === "in_force" ? "" : "Not binding until the text is published in the Official Journal."}</p>
            <DeadlinesTable rows={a.deadlines as DeadlineRow[]} />
          </>}

          <h2>Dated events</h2>
          <p className="small muted">Consultation, adoption and Official Journal publication are recorded as separate events. Planned or provisional dates are labelled as such.</p>
          {a.events.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Event</th><th>Date</th><th>Date status</th><th>Source</th><th>Note</th></tr></thead>
              <tbody>{a.events.map((e: { id: string; event_kind: string; event_date: string | null; date_status: string; source_url: string | null; note: string | null }) => (
                <tr key={e.id}><td>{lbl(EVENT_KIND, e.event_kind)}</td><td>{e.event_date ? fmtDate(e.event_date) : <span className="unknown">unknown</span>}</td>
                  <td>{lbl(DATE_STATUS, e.date_status)}</td><td className="small">{e.source_url && safeUrl(e.source_url) ? <a href={safeUrl(e.source_url)!} rel="noopener noreferrer" target="_blank">source</a> : "—"}</td><td className="small">{e.note}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No event recorded.</Empty>}
          {canEdit && (
            <details className="no-print"><summary>Add an event</summary>
              <form action={addInstrumentEvent} className="filters">
                <input type="hidden" name="instrument_id" value={a.id} /><input type="hidden" name="_return" value={here} />
                <label>Event<select name="event_kind">{EVENT_KIND.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label>
                <label>Date<input type="date" name="event_date" /></label>
                <label>Date status<select name="date_status">{DATE_STATUS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label>
                <label>Source (URL)<input name="source_url" /></label>
                <label>Note<input name="note" size={40} /></label>
                <button type="submit">Add event</button>
              </form>
            </details>
          )}

          <h2>Questions this instrument settles</h2>
          {a.questions.length ? (
            <ul>{a.questions.map((q: { link_id: string; code: string; title: string; rationale: string | null; active: boolean }) => (
              <li key={q.link_id}><Link href={`/questions/${q.code}`}>{q.code} {q.title}</Link>{!q.active && <span className="badge">moved</span>} <span className="small muted">{q.rationale}</span> {canEdit && <Unlink kind="act_question" id={q.link_id} returnTo={here} />}</li>
            ))}</ul>
          ) : <Empty>No question linked.</Empty>}
          {canEdit && <LinkForm kind="act_question" a={a.id} options={data.qOpts} returnTo={here} label="Link a question" extras={[{ name: "rationale", label: "Why" }]} />}

          <h2>Cases to submit</h2>
          {a.cases.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Case</th><th>Status</th><th>Evidence</th><th>Note</th><th></th></tr></thead>
              <tbody>{a.cases.map((c: { link_id: string; code: string; title: string; status: string; evidence_state: string; note: string | null }) => (
                <tr key={c.link_id}><td><Link href={`/acts/cases/${c.code}`}>{c.code}</Link> {c.title}</td><td className="small">{lbl(CASE_STATUS, c.status)}</td>
                  <td><span className={`badge ${EVIDENCE_CLASS[c.evidence_state] ?? ""}`}>{lbl(EVIDENCE, c.evidence_state)}</span></td><td className="small">{c.note}</td>
                  <td>{canEdit && <Unlink kind="act_case" id={c.link_id} returnTo={here} />}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No case linked yet: an anonymised dossier is needed to test this instrument.</Empty>}
          {canEdit && <LinkForm kind="act_case" a={a.id} options={data.cOpts} returnTo={here} label="Link a case"
            extras={[{ name: "evidence_state", label: "Evidence", options: EVIDENCE }, { name: "note", label: "Note" }]} />}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={data.v} returnTo={here} /></div>
      </div>
    </>
  );
}
