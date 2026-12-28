import Link from "next/link";
import { notFound } from "next/navigation";
import { isCommittee, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { monthPile } from "@/lib/changeProposals";
import { isPeriod, monthView, seesDrafts, stageTerms } from "@/lib/monthly";
import { closeMonth } from "@/server/monthly";
import { Flash, type SP } from "@/components/ui";

export default async function MonthQueue({ params, searchParams }: { params: Promise<{ period: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { period } = await params;
  const sp = await searchParams;
  if (!isPeriod(period)) notFound();
  const canSeeDraft = seesDrafts(user.roles);
  const canReview = user.roles.some((r) => ["reviewer", "researcher", "coordinator"].includes(r));
  const data = await withUser(user.id, async (db) => {
    const exists = (await db.query(`select status from app.review_months where period = $1 and workspace = app.current_ws()`, [period])).rows[0];
    if (!exists || (exists.status === "draft" && !canSeeDraft)) return null;
    return { v: await monthView(db, period), t: await stageTerms(db), undecided: isCommittee(user) && exists.status === "draft" ? (await monthPile(db, period)).pile.length : 0 };
  });
  if (!data) notFound();
  const { v, t, undecided } = data;
  const st = (c: string) => t.stages.find((x) => x.code === c);
  const reviewed = v.assessed, outstanding = v.total - v.assessed;
  return (
    <>
      <p className="small"><Link href="/monthly">Monthly review</Link></p>
      <h1>Review month {period} <span className={`badge ${v.status === "closed" ? "internal" : "warn"}`}>{v.status}</span></h1>
      <Flash sp={sp.saved === "closed" ? {} : sp} />
      {sp.saved === "closed" && <p className="flash ok">Month closed. Its records are now frozen; amendments are dated corrections.</p>}
      <p className="lede">Reference column: {v.prevPeriod}{v.prevStatus ? "" : " (no review on record)"}. Copying last month into a draft does not mark a question reviewed; only saving a review does.</p>
      <p><strong>{reviewed}</strong> reviewed · <strong>{outstanding}</strong> outstanding of {v.total}. {v.comparisons.Progressed} progressed · {v.comparisons.Stable} stable · {v.comparisons.Regressed} regressed · {v.comparisons["First observation"]} first observation(s).</p>
      {undecided > 0 && <p className="notice"><strong>{undecided}</strong> change proposal(s) await a decision before this month is closed: <Link href={`/committee?month=${period}`}>open the committee page →</Link></p>}
      <div className="table-wrap"><table>
        <thead><tr><th>ID</th><th>Question</th><th>{v.prevPeriod}: status · setting</th><th>{v.prevPeriod}: next milestone (to check)</th><th>{period}</th><th>Comparison</th><th></th></tr></thead>
        <tbody>{v.rows.map((r) => (
          <tr key={r.code}><td className="code"><Link href={`/questions/${r.code}?month=${period}`}>{r.code}</Link></td><td>{r.title}</td>
            <td className="small">{r.prev?.readiness ? <><span className="badge stage" style={{ background: st(r.prev.readiness)?.fill, color: st(r.prev.readiness)?.text }}>{st(r.prev.readiness)?.label}</span> {r.prev.setting}</> : <span className="unknown">no review</span>}</td>
            <td className="small">{r.prev?.next_milestone ?? ""}</td>
            <td className="small">{r.obs ? <><span className="badge stage" style={{ background: st(r.stage)?.fill, color: st(r.stage)?.text }}>{st(r.stage)?.label}</span> {r.obs.setting}</> : <span className="badge warn">not reviewed</span>}</td>
            <td className="small">{r.comparison}{r.editorial ? " · editorial" : ""}</td>
            <td>{canReview && <Link className="small" href={`/monthly/${period}/${r.code}`}>{v.status === "closed" ? "correct" : r.obs ? "edit" : "review"}</Link>}</td></tr>
        ))}</tbody>
      </table></div>
      {v.status === "draft" && user.roles.includes("coordinator") && (
        <form action={closeMonth} className="card" style={{ marginTop: 12 }}>
          <input type="hidden" name="period" value={period} />
          <p><strong>Close {period}.</strong> {reviewed}/{v.total} reviewed. Unreviewed questions stay “Not assessed”; nothing is carried forward.</p>
          {outstanding > 0 && <label><input type="checkbox" name="confirm_partial" value="yes" /> Close with partial coverage ({outstanding} not reviewed)</label>}
          {undecided > 0 && <><br /><label><input type="checkbox" name="confirm_pending" value="yes" /> Move the {undecided} undecided proposal(s) to next month</label></>}
          <div className="actions"><button type="submit">Close month</button></div>
        </form>
      )}
    </>
  );
}
