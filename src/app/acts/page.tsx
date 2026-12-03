import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { CASE_STATUS, EVENT_KIND, EVIDENCE, EVIDENCE_CLASS, KIND, lbl, listCases, listDeadlines, listInstruments, STATUS, TEXT_STATUS } from "@/lib/acts";
import { Empty, Flash, fmtDate, type SP } from "@/components/ui";
import { DeadlinesTable, type DeadlineRow } from "@/components/Deadlines";

export default async function ActsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const { acts, cases, deadlines } = await withUser(user.id, async (db) => ({ acts: await listInstruments(db), cases: await listCases(db), deadlines: await listDeadlines(db) }));
  const groups = TEXT_STATUS.map(([code, label]) => ({ code, label, rows: acts.filter((a) => a.text_status === code) })).filter((g) => g.rows.length);
  return (
    <>
      <h1>Commission implementing acts {ws === "coal" ? "— Coal" : "— Oil & Gas"}</h1>
      <p className="lede">One record per instrument: legal basis and version, nature, object, authority, status, planned and effective dates, official
        source, the questions it settles, the cases to submit and the decision expected. The law in force, the agreed text and the future acts are kept apart;
        consultation, adoption and Official Journal publication are separate dated events.</p>
      <Flash sp={sp} />
      {canCreate(user) && <p><Link className="btn secondary" href="/new/act">New instrument</Link> <Link className="btn secondary" href="/new/case">New case for the Commission</Link></p>}
      {groups.length ? groups.map((g) => (
        <section key={g.code}>
          <h2>{g.label}</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>ID</th><th>Instrument</th><th>Nature · status</th><th>Due / last event</th><th>Questions</th><th>Cases (evidence)</th><th>Decision expected</th></tr></thead>
            <tbody>{g.rows.map((a) => (
              <tr key={a.code}>
                <td className="code"><Link href={`/acts/${a.code}`}>{a.code}</Link>{a.parent_code && <div className="small muted">under {a.parent_code}</div>}</td>
                <td><Link href={`/acts/${a.code}`}>{a.title}</Link>{a.scope_kind !== "general" && <div className="small"><span className="badge">{a.scope_kind === "country_procedure" ? "procedure for countries" : `decision on ${a.country ?? "a country"}`}</span></div>}</td>
                <td className="small">{lbl(KIND, a.instrument_kind)}<br /><strong>{lbl(STATUS, a.status)}</strong></td>
                <td className="small">{a.due_date ? <>due {fmtDate(a.due_date)}</> : null}{a.last_event && <div className="muted">{lbl(EVENT_KIND, a.last_event.kind)} {fmtDate(a.last_event.date)}{a.last_event.date_status !== "actual" ? ` (${a.last_event.date_status})` : ""}</div>}</td>
                <td className="small">{a.questions.length ? a.questions.map((q: { code: string; title: string }) => <div key={q.code}><Link href={`/questions/${q.code}`} title={q.title}>{q.code}</Link></div>) : <span className="unknown">none</span>}</td>
                <td className="small">{a.cases.length ? a.cases.map((c: { code: string; title: string; state: string }) => <div key={c.code}><Link href={`/acts/cases/${c.code}`} title={c.title}>{c.code}</Link> <span className={`badge ${EVIDENCE_CLASS[c.state] ?? ""}`}>{lbl(EVIDENCE, c.state)}</span></div>) : <span className="unknown">no case yet</span>}</td>
                <td className="small">{a.decision_expected ?? <span className="unknown">—</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )) : <Empty>No instrument recorded in this workspace.</Empty>}

      <h2 id="deadlines">Regulatory deadlines</h2>
      <p className="small muted">Dated obligations, in date order, as written in the text that sets them. A date from an agreed text is not binding until
        the text is published in the Official Journal; until then the previous date still applies in law.</p>
      {deadlines.length ? <DeadlinesTable rows={deadlines as DeadlineRow[]} showInstrument /> : <Empty>No deadline recorded in this workspace.</Empty>}

      <h2>Cases to put to the Commission</h2>
      <p className="small muted">Anonymised dossiers. An unfavourable result or the impossibility of obtaining data is recorded as well. Sending anything outside is a separate decision.</p>
      {cases.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Case</th><th>Status</th><th>Question to the Commission</th><th>Instruments (evidence)</th></tr></thead>
          <tbody>{cases.map((c) => (
            <tr key={c.code}><td className="code"><Link href={`/acts/cases/${c.code}`}>{c.code}</Link></td><td>{c.title}</td><td className="small">{lbl(CASE_STATUS, c.status)}</td>
              <td className="small">{c.question_to_commission}</td>
              <td className="small">{c.instruments.map((i: { code: string; state: string }) => <div key={i.code}><Link href={`/acts/${i.code}`}>{i.code}</Link> <span className={`badge ${EVIDENCE_CLASS[i.state] ?? ""}`}>{lbl(EVIDENCE, i.state)}</span></div>)}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No case recorded.</Empty>}
    </>
  );
}
