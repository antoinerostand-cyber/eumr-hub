import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listMonths, observationsFor } from "@/lib/monthly";
import { openMonth } from "@/server/monthly";
import { Flash, fmtDate, type SP } from "@/components/ui";

export default async function MonthlyIndex({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const isCoord = user.roles.includes("coordinator");
  const canSeeDraft = user.roles.some((r) => ["reviewer", "researcher", "coordinator"].includes(r));
  const { months, total } = await withUser(user.id, async (db) => {
    const ms = (await listMonths(db)).filter((m) => m.status === "closed" || canSeeDraft);
    const total = Number((await db.query(`select count(*) from app.sub_issues where taxonomy_version = app.active_taxonomy() and workspace = app.current_ws() and active`)).rows[0].count);
    const out = [];
    for (const m of ms) out.push({ ...m, reviewed: [...(await observationsFor(db, m.period)).values()].filter((o) => o.impl_code !== "X").length });
    return { months: out, total };
  });
  const next = (() => { const d = new Date(); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; })();
  return (
    <>
      <h1>Monthly review</h1>
      <p className="lede">Each month, every active question is revisited: did last month’s next milestone happen, what dated evidence shows it, and what should we look for next? November 2026 is the opening baseline. Closed months are frozen; amendments are recorded as dated corrections.</p>
      <Flash sp={sp} />
      <div className="table-wrap"><table>
        <thead><tr><th>Month</th><th>Status</th><th className="num">Reviewed</th><th>Note</th><th></th></tr></thead>
        <tbody>{months.map((m) => (
          <tr key={m.period}><td className="code"><Link href={`/monthly/${m.period}`}>{m.period}</Link></td>
            <td>{m.status === "closed" ? <span className="badge internal">closed {fmtDate(m.closed_at)}</span> : <span className="badge warn">draft</span>}</td>
            <td className="num">{m.reviewed} / {total}</td><td className="small">{m.note}</td>
            <td><Link href={`/charts?month=${m.period}`}>charts</Link></td></tr>
        ))}</tbody>
      </table></div>
      {isCoord ? (
        <form action={openMonth} className="filters" style={{ marginTop: 12 }}>
          <label>Open a new review month (YYYY-MM)<input name="period" defaultValue={next} pattern="\d{4}-(0[1-9]|1[0-2])" required /></label>
          <label>Note<input name="note" /></label>
          <button type="submit">Open month</button>
        </form>
      ) : <p className="small muted">Opening and closing a month requires the coordinator role.</p>}
    </>
  );
}
