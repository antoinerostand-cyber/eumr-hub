import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { monthView, RANK, resolveMonth, stageTerms } from "@/lib/monthly";
import { computedOf, computedStatuses } from "@/lib/computedStatus";
import { MonthPicker } from "@/components/MonthPicker";
import { Empty, type SP } from "@/components/ui";

const KIND: Record<string, string> = { solution: "solution", pilot: "pilot", evidence: "evidence", decision: "decision" };

export default async function StatusCheck({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const data = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    if (!m.period) return null;
    return { m, v: await monthView(db, m.period), t: await stageTerms(db), c: await computedStatuses(db) };
  });
  if (!data) return <><h1>Status check</h1><Empty>No review month available.</Empty></>;
  const { v, t, c, m } = data;
  const term = (code: string) => t.stages.find((s) => s.code === code) ?? t.stages[t.stages.length - 1];
  const rows = v.rows.map((r) => {
    const comp = computedOf(c, r.id);
    const diff = r.stage === "X" ? "not reviewed" : comp.status === r.stage ? "match" : RANK[comp.status] < RANK[r.stage] ? "records lower" : "records higher";
    return { r, comp, diff };
  });
  const n = (d: string) => rows.filter((x) => x.diff === d).length;
  const filter = typeof sp.show === "string" ? sp.show : "gaps";
  const shown = filter === "all" ? rows : rows.filter((x) => x.diff !== "match");
  const Badge = ({ code }: { code: string }) => { const s = term(code); return <span className="badge stage" style={{ background: s.fill, color: s.text }}>{s.label}</span>; };
  return (
    <>
      <p className="small"><Link href="/charts">Charts</Link></p>
      <h1>Status check — {ws === "coal" ? "Coal" : "Oil & Gas"}</h1>
      <p className="lede">The status you chose for {v.period}, compared with the status that follows from the records linked to each question:
        a solution (Candidate solutions), a pilot or test in progress (Under validation), evidence of a demonstrated result (Partially resolved),
        a written authority decision (Resolved). Nothing is changed automatically.</p>
      <MonthPicker months={m.months} current={v.period} action="/charts/check" />
      <div className="grid4">
        <div className="card"><span className="stat">{n("match")}</span><span className="small muted">match</span></div>
        <div className="card"><span className="stat">{n("records lower")}</span><span className="small muted">records support a lower status (missing link or overstated status)</span></div>
        <div className="card"><span className="stat">{n("records higher")}</span><span className="small muted">records support a higher status (status to review)</span></div>
        <div className="card"><span className="stat">{n("not reviewed")}</span><span className="small muted">not reviewed this month</span></div>
      </div>
      <p className="small">{filter === "all" ? <Link href={`/charts/check?month=${v.period}`}>Show only differences</Link> : <Link href={`/charts/check?month=${v.period}&show=all`}>Show all {rows.length} questions</Link>}</p>
      {shown.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Question</th><th>Chosen ({v.period})</th><th>From records</th><th>Difference</th><th>Records</th></tr></thead>
          <tbody>{shown.map(({ r, comp, diff }) => (
            <tr key={r.code}><td className="code"><Link href={`/questions/${r.code}?month=${v.period}`}>{r.code}</Link></td><td>{r.title}</td>
              <td><Badge code={r.stage} /></td><td><Badge code={comp.status} /></td><td className="small">{diff}</td>
              <td className="small">{comp.basis.length ? comp.basis.map((b, i) => <div key={i}>{KIND[b.kind]} <Link href={b.href}>{b.code}</Link></div>) : <span className="unknown">no linked record</span>}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No difference: every chosen status is supported by the linked records.</Empty>}
    </>
  );
}
