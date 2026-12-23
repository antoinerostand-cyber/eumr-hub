import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { listProposals, type Proposal } from "@/lib/proposals";
import { computedOf, computedStatuses } from "@/lib/computedStatus";
import { observationsFor, defaultMonth, stageTerms } from "@/lib/monthly";
import { approveProposals, removeProposal } from "@/server/review";
import { Empty, type SP } from "@/components/ui";

const KIND_LABEL: Record<string, string> = { solution_link: "solution", pilot_link: "pilot", evidence: "evidence", deadline_link: "deadline", source_link: "source" };
const EV_LABEL: Record<string, string> = { demonstrated_result: "demonstrated result", test_in_progress: "test in progress" };

export default async function Proposals({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const type = typeof sp.type === "string" ? sp.type : "all";
  const gapsOnly = sp.gaps === "1";
  const data = await withUser(user.id, async (db) => {
    const p = await listProposals(db, ws);
    const period = await defaultMonth(db);
    const obs = period ? await observationsFor(db, period) : new Map();
    return { ...p, period, obs, computed: await computedStatuses(db), t: await stageTerms(db) };
  });
  const canDecide = user.roles.some((r) => ["coordinator", "reviewer"].includes(r));
  const term = (code: string) => data.t.stages.find((s) => s.code === code) ?? data.t.stages[data.t.stages.length - 1];
  const Badge = ({ code }: { code: string }) => { const s = term(code); return <span className="badge stage" style={{ background: s.fill, color: s.text }}>{s.label}</span>; };
  const rank: Record<string, number> = { open: 1, candidate_solutions: 2, under_validation: 3, partially_resolved: 4, resolved: 5 };
  let items = data.items.filter((i) => type === "all" || type === "new_solution" ? true : i.kind === type);
  if (type === "new_solution") items = [];
  const groups = new Map<string, { code: string; title: string; id: string; items: Proposal[] }>();
  for (const i of items) {
    const g = groups.get(i.questionId) ?? { code: i.questionCode, title: i.questionTitle, id: i.questionId, items: [] };
    g.items.push(i);
    groups.set(i.questionId, g);
  }
  let list = [...groups.values()].sort((a, b) => a.code.localeCompare(b.code));
  const chosen = (qid: string) => data.obs.get(qid)?.readiness ?? "X";
  if (gapsOnly) list = list.filter((g) => chosen(g.id) !== "X" && chosen(g.id) !== computedOf(data.computed, g.id).status);
  const total = data.items.length + data.newSolutions.length;
  const here = `/review/proposals?${new URLSearchParams({ type, ...(gapsOnly ? { gaps: "1" } : {}) }).toString()}`;
  const showNew = type === "all" || type === "new_solution";
  return (
    <>
      <p className="small"><Link href="/review">Review</Link></p>
      <h1>Proposals to validate — {ws === "coal" ? "Coal" : "Oil & Gas"}</h1>
      <p className="lede"><strong>{total}</strong> proposal(s) awaiting a decision in this workspace: links between questions and solutions, pilots, evidence, sources or regulatory deadlines,
        and new solution records. <strong>Validate</strong> keeps it and marks it approved; <strong>Remove</strong> deletes the link (or archives the record). Every decision is recorded in the history.</p>
      {sp.saved && <p className="flash ok">{sp.saved} record(s) approved.</p>}
      {sp.removed && <p className="flash ok">Removed.</p>}
      {sp.error && <p className="flash err">{String(sp.error)}</p>}
      {!canDecide && <p className="flash err">You can read the proposals; only reviewers and coordinators can decide.</p>}
      <form method="get" className="filters">
        <label>Type<select name="type" defaultValue={type}>
          <option value="all">All</option><option value="solution_link">Solution links</option><option value="pilot_link">Pilot links</option>
          <option value="evidence">Evidence</option><option value="deadline_link">Deadlines</option><option value="source_link">Source links</option><option value="new_solution">New solution records</option></select></label>
        <label><input type="checkbox" name="gaps" value="1" defaultChecked={gapsOnly} /> only questions where the chosen status differs from the records</label>
        <button type="submit" className="secondary">Filter</button>
      </form>

      {showNew && data.newSolutions.length > 0 && (
        <section>
          <h2>New solution records ({data.newSolutions.length})</h2>
          <p className="small muted">Created from the sources cited in the November reviews. Validating a record does not validate its question links (below).</p>
          {canDecide && (
            <form action={approveProposals} className="no-print"><input type="hidden" name="_return" value={here} />
              {data.newSolutions.map((s) => <input key={s.id} type="hidden" name="id" value={s.id} />)}
              <button type="submit" className="secondary">Validate all {data.newSolutions.length} new solution records</button></form>
          )}
          <div className="table-wrap"><table>
            <thead><tr><th>ID</th><th>Solution</th><th>Limit</th><th>Questions</th><th></th></tr></thead>
            <tbody>{data.newSolutions.map((s) => (
              <tr key={s.id}><td className="code"><Link href={`/solutions/${s.code}`}>{s.code}</Link></td>
                <td>{s.title}<div className="small muted">{s.provider}</div></td><td className="small">{s.gap}</td>
                <td className="small">{s.questions.join(", ")}</td>
                <td className="actions-cell">{canDecide && <>
                  <form action={approveProposals}><input type="hidden" name="_return" value={here} /><input type="hidden" name="id" value={s.id} /><button type="submit">Validate</button></form>
                  <form action={removeProposal}><input type="hidden" name="_return" value={here} /><input type="hidden" name="kind" value="solution" /><input type="hidden" name="id" value={s.id} /><button type="submit" className="danger">Remove</button></form>
                </>}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {type !== "new_solution" && <>
        <h2>By question ({list.length})</h2>
        {list.length ? list.map((g) => (
          <section key={g.id} className="card proposal-group" id={`q-${g.code}`}>
            <h3 style={{ marginTop: 0 }}><Link href={`/questions/${g.code}`}>{g.code}</Link> {g.title}</h3>
            <p className="small">Your status{data.period ? ` (${data.period})` : ""}: <Badge code={chosen(g.id)} /> · from records: <Badge code={computedOf(data.computed, g.id).status} />
              {chosen(g.id) !== "X" && rank[computedOf(data.computed, g.id).status] > rank[chosen(g.id)] && <strong> — records support a higher status: review your status or remove a link</strong>}</p>
            <ul className="proposal-list">{g.items.map((i) => (
              <li key={i.ids.join()}>
                <span className="badge">{KIND_LABEL[i.kind]}{i.evidenceKind ? ` · ${EV_LABEL[i.evidenceKind] ?? i.evidenceKind}` : ""}</span>{" "}
                <Link href={i.href}>{i.code}</Link> {i.kind === "evidence" ? <q>{i.label}</q> : i.label}
                {i.rationale && <div className="small muted">{i.rationale.replace(/^Proposed (link|deadline) \(\d{4}-\d{2}-\d{2}\), to validate:\s*/, "")}</div>}
                {canDecide && <span className="proposal-actions">
                  <form action={approveProposals}><input type="hidden" name="_return" value={`${here}#q-${g.code}`} /><input type="hidden" name="id" value={i.ids.join(",")} /><button type="submit">Validate</button></form>
                  <form action={removeProposal}><input type="hidden" name="_return" value={`${here}#q-${g.code}`} /><input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="id" value={i.ids[0]} /><button type="submit" className="danger">Remove</button></form>
                </span>}
              </li>
            ))}</ul>
            {canDecide && g.items.length > 1 && (
              <form action={approveProposals}><input type="hidden" name="_return" value={`${here}#q-${g.code}`} />
                {g.items.map((i) => <input key={i.ids.join()} type="hidden" name="id" value={i.ids.join(",")} />)}
                <button type="submit" className="secondary">Validate all {g.items.length} for {g.code}</button></form>
            )}
          </section>
        )) : <Empty>No proposal awaiting a decision{gapsOnly ? " for questions with a difference" : ""}.</Empty>}
      </>}
    </>
  );
}
