import Link from "next/link";
import { hasRole, isCommittee, requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { choicesFor, committeeMonths, fieldLabel, fingerprint, monthPile, stacks, targetHref, type ChangeProposal, type Stack } from "@/lib/changeProposals";
import { stageTerms } from "@/lib/monthly";
import { giveOpinion, markProposalDone, setCommitteeDates } from "@/server/changeProposals";
import { MonthPicker } from "@/components/MonthPicker";
import { Changed, DecisionBadge, FieldValue } from "@/components/proposals";
import { DecisionForm } from "@/components/proposalForms";
import { Empty, SourceList, type SP } from "@/components/ui";

const DONE: Record<string, string> = { accept: "Accepted.", reject: "Recorded: not retained.", defer: "Postponed to the next month.", carried: "Marked as carried out.", dates: "Dates saved.", opinion: "Opinion saved." };
const STANCE = { for: "In favour", against: "Against", unsure: "Unsure" } as const;

export default async function CommitteePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  if (!isCommittee(user)) return <><h1>Committee</h1><p className="flash err">This page is for committee members. Your own proposals are under <Link href="/proposals">My proposals</Link>.</p></>;
  const data = await withUser(user.id, async (db) => {
    const months = await committeeMonths(db);
    // the month being prepared: the oldest one still open, otherwise the latest closed one
    const period = months.find((m) => m.period === sp.month)?.period ?? months.find((m) => m.status === "draft")?.period ?? months.at(-1)?.period;
    if (!period) return null;
    const p = await monthPile(db, period);
    return { ...p, months, period, toDecide: await stacks(db, p.pile, period), deferred: await stacks(db, p.postponed, period), t: (await stageTerms(db)).stages };
  });
  const wsName = ws === "coal" ? "Coal" : "Oil & Gas";
  if (!data) return <><h1>Committee — {wsName}</h1><Empty>No review month yet. A coordinator opens one under Monthly review.</Empty></>;
  const { month, months, period, pile, toDecide, deferred, late, settled, t } = data;
  const open = month!.status === "draft";
  const coordinator = hasRole(user, "coordinator");
  const minors = pile.filter((p) => p.minor).length;

  const Proposal = ({ p, s }: { p: ChangeProposal; s: Stack }) => (
    <article className="proposal-card" id={p.code}>
      <p style={{ margin: 0 }}><strong className="code">{p.code}</strong> · {p.author ?? "unknown author"} · <span className="small muted">{p.submitted}</span>{" "}
        {p.minor && <span className="badge">minor correction</span>}{" "}
        {p.decisions.filter((d) => d.decision === "deferred").map((d) => <span key={d.id} className="badge warn">postponed in {d.period}</span>)}</p>
      <dl className="kv small" style={{ marginTop: 6 }}>
        <dt>{p.field === "other" ? "Suggestion" : "Proposed"}</dt><dd><Changed field={p.field} before={s.current} after={p.proposed_value} t={t} /></dd>
        <dt>Why</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.rationale}</dd>
        <dt>Sources</dt><dd><SourceList text={p.sources} /></dd>
        <dt>Interest declared</dt><dd>{p.interest ?? <span className="unknown">none declared</span>}</dd>
        {p.opinions.length > 0 && <><dt>Opinions</dt><dd>{p.opinions.map((o) => <div key={o.member_id}><strong>{STANCE[o.stance]}</strong> · {o.member}{o.comment && <span style={{ whiteSpace: "pre-wrap" }}> — {o.comment}</span>}</div>)}</dd></>}
        {p.decisions.map((d) => <div key={d.id} style={{ display: "contents" }}><dt>Decision {d.decided_at}</dt><dd><DecisionBadge d={d} /> {d.reason}</dd></div>)}
      </dl>
      {p.targetId && p.field !== "other" && fingerprint(p.base_value) !== fingerprint(s.current) && <p className="notice">The current value has changed since this proposal was written. The marks above compare it with today’s value.</p>}
      {open && p.author_id !== user.id && (() => { const mine = p.opinions.find((o) => o.member_id === user.id); return (
        <details className="no-print"><summary>{mine ? "Change my opinion" : "Give my opinion"}</summary>
          <form action={giveOpinion} className="decision-form">
            <input type="hidden" name="id" value={p.id} /><input type="hidden" name="period" value={period} />
            <div className="checks">{Object.entries(STANCE).map(([v, l]) => <label key={v}><input type="radio" name="stance" value={v} required defaultChecked={mine?.stance === v} /> {l}</label>)}</div>
            <div className="field"><label htmlFor={`op-${p.id}`}>Comment (seen by the committee only)</label><textarea id={`op-${p.id}`} name="comment" defaultValue={mine?.comment ?? ""} /></div>
            <div className="actions"><button type="submit" className="secondary">Save my opinion</button></div>
          </form>
        </details>); })()}
      {open && coordinator && (
        <details className="no-print"><summary>Decide on {p.code}</summary>
          {p.author_id === user.id && <p className="small muted">You wrote this proposal. The decision will be marked as taken by its author.</p>}
          <DecisionForm key={`${p.id}-${fingerprint(s.current)}`} id={p.id} period={period} field={p.field} proposed={p.proposed_value} expected={fingerprint(s.current)} choices={choicesFor(p.field, t)}
            others={p.field === "other" ? [] : s.items.filter((x) => x.id !== p.id).map((x) => ({ id: x.id, code: x.code }))} canFastTrack={p.minor} acceptable={!!p.targetId} />
        </details>
      )}
    </article>
  );
  const Stacks = ({ list }: { list: Stack[] }) => list.map((s, k) => (
    <section key={s.key} className="card proposal-stack">
      {(k === 0 || list[k - 1].code !== s.code) && <h3>{s.items[0].targetId ? <Link className="code" href={targetHref(s.kind, s.code)}>{s.code}</Link> : <span className="code">{s.code}</span>} {s.title}</h3>}
      <p><strong>{fieldLabel(s.kind, s.field)}</strong> · {s.items.length} proposal{s.items.length > 1 ? "s" : ""}{!s.items[0].targetId && <> · <span className="badge restricted">deleted since</span></>}</p>
      {s.field !== "other" && <div className="current-value small"><span className="muted">Now: </span><FieldValue field={s.field} value={s.current} t={t} /></div>}
      {s.items.map((p) => <Proposal key={p.id} p={p} s={s} />)}
    </section>
  ));

  return (
    <>
      <h1>Committee — {wsName}, {period} <span className={`badge ${open ? "warn" : "internal"}`}>{open ? "open" : "closed"}</span></h1>
      <p className="lede">Proposals to settle before the monthly report, grouped by question and by item. {coordinator ? "Accepting one applies it at once." : "Give your opinion on each; a coordinator records the decisions."} <Link href="/help">How it works</Link></p>
      <MonthPicker months={months} current={period} action="/committee" />
      {sp.done && <p className="flash ok" role="status">{DONE[String(sp.done)] ?? "Saved."}</p>}
      {sp.error && <p className="flash err" role="alert">{String(sp.error)}</p>}
      {!open && <p className="notice">This month is closed: its decisions are final. {months.some((m) => m.status === "draft") ? "Choose an open month above to decide on pending proposals." : <>To decide on pending proposals, a coordinator opens the next month under <Link href="/monthly">Monthly review</Link>.</>}</p>}
      {open && (coordinator ? (
        <form action={setCommitteeDates} className="filters no-print">
          <input type="hidden" name="period" value={period} />
          <label>Committee meeting<input type="date" name="meeting" defaultValue={month!.meeting ?? ""} /></label>
          <label>Proposals received by (empty = 7 days before)<input type="date" name="deadline" defaultValue={month!.deadline ?? ""} /></label>
          <button type="submit" className="secondary">Save dates</button>
        </form>
      ) : <p>Meeting: <strong>{month!.meeting ?? "date to be set"}</strong>{month!.deadline && <> · proposals received by {month!.deadline}</>}</p>)}

      {open && <>
        <h2>To decide ({pile.length})</h2>
        {minors > 0 && <p className="small muted">{minors} minor correction(s) are included: a coordinator can settle them without waiting for the meeting.</p>}
        {toDecide.length ? <Stacks list={toDecide} /> : <Empty>Nothing to decide for {period}.</Empty>}
        {late.length > 0 && <><h2>Received after the deadline ({late.length})</h2>
          <p className="small muted">For the next month. To include them now, move the deadline above.</p>
          <ul className="small">{late.map((p) => <li key={p.id}><span className="code">{p.code}</span> {p.targetCode} · {fieldLabel(p.kind, p.field)} · {p.author} · {p.submitted}</li>)}</ul></>}
      </>}
      {deferred.length > 0 && <><h2>Postponed ({data.postponed.length})</h2><Stacks list={deferred} /></>}

      <h2>Settled in {period} ({settled.length})</h2>
      {settled.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Proposal</th><th>Item</th><th>Decision</th><th>Value retained</th><th>Reason</th><th></th></tr></thead>
          <tbody>{settled.map((p) => { const d = p.decisions.at(-1)!; return (
            <tr key={p.id}><td className="small"><span className="code">{p.code}</span><div>{p.author}</div></td>
              <td className="small">{p.targetId ? <Link className="code" href={targetHref(p.kind, p.targetCode)}>{p.targetCode}</Link> : <span className="code">{p.targetCode}</span>} {fieldLabel(p.kind, p.field)}</td>
              <td className="small"><DecisionBadge d={d} /><div className="muted">{d.decided_at} · {d.decided_by}{d.own_proposal ? " (also its author)" : ""}{d.fast_track ? " · outside the meeting" : ""}</div></td>
              <td className="small">{d.final_value ? <FieldValue field={p.field} value={d.final_value} t={t} /> : "—"}</td><td className="small">{d.reason}</td>
              <td className="small">{p.field === "other" && (d.decision === "accepted" || d.decision === "amended") && (d.done ? "carried out" : coordinator
                ? <form action={markProposalDone}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="period" value={period} /><button type="submit" className="secondary">Mark as carried out</button></form> : <span className="badge warn">to be carried out</span>)}</td></tr>); })}</tbody>
        </table></div>
      ) : <Empty>No decision recorded yet.</Empty>}
      <p className="small no-print"><Link href={`/charts?month=${period}&c=1&c=6&c=8&c=9`}>Monthly report {period} →</Link> · <Link href={`/monthly/${period}`}>Review month {period} →</Link></p>
    </>
  );
}
