import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { resolveMonth, stageTerms } from "@/lib/monthly";
import { backPlanning, planningStory, CATEGORIES, CRITICAL_MONTHS, MARGIN_MONTHS, STEP_MONTHS, type PlanCategory } from "@/lib/planning";
import { MonthPicker } from "@/components/MonthPicker";
import { Empty, type SP } from "@/components/ui";
import { DeadlineTimeline } from "@/components/planningCharts";

const CAT_CLASS: Record<PlanCategory, string> = { late: "plan-late", critical: "plan-critical", on_track: "plan-ok", resolved: "plan-done", no_deadline: "plan-none" };

export default async function PlanningPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const data = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    if (!m.period) return null;
    return { m, p: await backPlanning(db, m.period), t: await stageTerms(db) };
  });
  if (!data) return <><h1>Back-planning</h1><Empty>No review month available.</Empty></>;
  const { m, p, t } = data;
  const term = (code: string) => t.stages.find((s) => s.code === code) ?? t.stages[t.stages.length - 1];
  const show = typeof sp.show === "string" && CATEGORIES.some(([c]) => c === sp.show) ? (sp.show as PlanCategory) : null;
  const rows = show ? p.rows.filter((r) => r.category === show) : p.rows.filter((r) => r.category === "late" || r.category === "critical");
  const q = (extra: string) => `/planning?month=${p.period}${extra}`;
  const stepLine = Object.entries(STEP_MONTHS).map(([s, n]) => `${term(s).label} → next: ${n} months`).join(" · ");
  return (
    <>
      <h1>Back-planning — {ws === "coal" ? "Coal" : "Oil & Gas"}</h1>
      <p className="lede">For each question: the regulatory deadline it must meet, the date by which it must be resolved, the time still needed from
        its status of the month, and the margin left. Questions with a negative margin are late; under {CRITICAL_MONTHS} months they are on the critical path.</p>
      <MonthPicker months={m.months} current={p.period} action="/planning" />
      <div className="grid4 plan-cards">
        {CATEGORIES.map(([c, label, def]) => (
          <Link key={c} href={q(`&show=${c}`)} className={`card ${CAT_CLASS[c]}${show === c ? " selected" : ""}`}>
            <span className="stat">{p.counts[c]}</span><span className="small"><strong>{label}</strong> — {def}</span>
          </Link>
        ))}
      </div>
      <p className="small no-print">
        {show ? <Link href={q("")}>Show the critical list (late and critical path)</Link> : <>Showing late and critical-path questions. </>}
        {" · "}<Link href={q("&show=on_track")}>on track</Link>{" · "}<Link href={q("&show=no_deadline")}>no deadline</Link>
        {" · "}<a href={`/export/planning?month=${p.period}&format=xlsx`}>Excel export (all questions)</a>
        {" · "}<Link href={`/planning/year?month=${p.period}`}><strong>Year plan: what to launch each quarter</strong></Link>
      </p>
      {p.proposedLinks > 0 && <p className="small warn-text">{p.proposedLinks} question–deadline link(s) are still proposals, marked “proposed” below.
        Validate or remove them on the <Link href="/review/proposals?type=deadline_link">proposals screen</Link>.</p>}

      <h2>Deadlines and back-planning — {p.period}</h2>
      <p className="story">{planningStory(p)}</p>
      <DeadlineTimeline p={p} t={t} />

      <h2>{show ? CATEGORIES.find(([c]) => c === show)![1] : "Critical list"} — {p.period} <span className="small muted">({rows.length} questions, reference date {p.ref})</span></h2>
      {rows.length ? (
        <div className="table-wrap"><table className="planning">
          <thead><tr><th>ID</th><th>Question</th><th>Status</th><th>Deadline</th><th>Resolve by</th><th>Time needed</th><th>Start at the latest</th><th>Margin</th></tr></thead>
          <tbody>{rows.map((r) => {
            const s = term(r.status);
            return (
              <tr key={r.code} className={CAT_CLASS[r.category]}>
                <td className="code"><Link href={`/questions/${r.code}?month=${p.period}`}>{r.code}</Link></td>
                <td>{r.title}<div className="small muted">{r.parent} · {r.parentTitle}</div></td>
                <td><span className="badge stage" style={{ background: s.fill, color: s.text }}>{s.label}</span></td>
                <td className="small">{r.deadline ? <><strong>{r.deadline.date}</strong> {r.deadline.article}{r.deadline.proposed && <span className="badge">proposed</span>}
                  <div className="muted">{r.deadline.obligation}</div>{r.deadline.others > 0 && <div className="muted">+{r.deadline.others} later deadline(s)</div>}</> : <span className="unknown">none linked</span>}</td>
                <td className="small">{r.needBy ?? "—"}</td>
                <td className="small">{r.category === "resolved" ? "—" : `${r.remaining} months`}{r.status === "X" && <div className="muted">not reviewed: planned as Open</div>}</td>
                <td className="small">{r.latestStart ?? "—"}</td>
                <td><strong>{r.margin === null || r.category === "resolved" ? "—" : `${r.margin > 0 ? "+" : ""}${r.margin} months`}</strong></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <Empty>No question in this list.</Empty>}

      <h2>How it is calculated</h2>
      <ul className="small">
        <li><strong>Deadline</strong>: the earliest regulatory deadline linked to the question (<Link href="/acts#deadlines">Commission acts → Regulatory deadlines</Link>). Dates from the agreed amendment are not binding until published in the Official Journal.</li>
        <li><strong>Resolve by</strong> = deadline − {MARGIN_MONTHS} months, so that the actors concerned can apply the solution.</li>
        <li><strong>Time needed</strong>: sum of the default durations of the remaining steps — {stepLine}. A question not reviewed this month is planned as Open.</li>
        <li><strong>Start at the latest</strong> = resolve-by date − time needed. <strong>Margin</strong> = months between the end of the review month ({p.ref}) and that date.</li>
        <li>Default values, the same for every question; they are an order of magnitude, not a forecast. No responsible party is assigned.</li>
      </ul>
    </>
  );
}
