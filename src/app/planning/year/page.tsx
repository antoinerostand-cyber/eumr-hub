import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { resolveMonth, stageTerms } from "@/lib/monthly";
import { MARGIN_MONTHS, STEP_MONTHS } from "@/lib/planning";
import { ACTIONS, defaultYear, routeLabel, yearPlan, type PlanStep } from "@/lib/yearPlan";
import { MonthPicker } from "@/components/MonthPicker";
import { Empty, type SP } from "@/components/ui";
import { YearGantt } from "@/components/YearGantt";

const fmt = (s: string) => new Date(Date.parse(`${s}T00:00:00Z`)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

/** Steps grouped by issue (issue code order), questions in code order. */
function byIssue(steps: PlanStep[]) {
  const out: { parent: string; title: string; steps: PlanStep[] }[] = [];
  for (const st of [...steps].sort((a, b) => a.code.localeCompare(b.code))) {
    const g = out.find((x) => x.parent === st.parent) ?? (out.push({ parent: st.parent, title: st.parentTitle, steps: [] }), out[out.length - 1]);
    g.steps.push(st);
  }
  return out;
}

function StepItem({ s, period }: { s: PlanStep; period: string }) {
  return (
    <li>
      <Link href={`/questions/${s.code}?month=${period}`}><strong>{s.code}</strong></Link> {s.title}
      <div className="small muted">
        {s.kind === "validate" && <>{s.label} · </>}from {fmt(s.start)} · resolve by {s.needBy} ({s.article})
        {s.late && <> · <span className="warn-text">ends after the resolve-by date</span></>}
        {s.missingPilot && <> · <span className="badge warn">no pilot linked</span></>}
        {s.kind === "validate" && s.pilots.length > 0 && <> · pilot {s.pilots.join(", ")}</>}
      </div>
    </li>
  );
}

export default async function YearPlanPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const data = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    if (!m.period) return null;
    const year = typeof sp.year === "string" && /^20\d\d$/.test(sp.year) ? Number(sp.year) : defaultYear(m.period);
    return { m, y: await yearPlan(db, m.period, year), t: await stageTerms(db) };
  });
  if (!data) return <><h1>Year plan</h1><Empty>No review month available.</Empty></>;
  const { m, y, t } = data;
  const term = (c: string) => t.stages.find((s) => s.code === c);
  const link = (year: number) => `/planning/year?month=${y.period}&year=${year}`;
  const launches = y.quarters.reduce((n, q) => n + q.launches, 0);
  return (
    <>
      <h1>Year plan {y.year} — {ws === "coal" ? "Coal" : "Oil & Gas"}</h1>
      <p className="lede">What must be launched in {y.year}, quarter by quarter, so that each question is resolved before its regulatory deadline:
        the back-planning of {y.period} cut into its steps. <Link href={`/planning?month=${y.period}`}>Back to the back-planning</Link></p>
      <MonthPicker months={m.months} current={y.period} action="/planning/year" />
      <p className="small no-print">
        Year: <Link href={link(y.year - 1)}>← {y.year - 1}</Link> · <strong>{y.year}</strong> · <Link href={link(y.year + 1)}>{y.year + 1} →</Link>
        {" · "}<a href={`/export/year-plan?month=${y.period}&year=${y.year}&format=xlsx`}>Excel export</a>
        {y.status === "draft" && <> · <span className="warn-text">based on a draft month</span></>}
      </p>

      <div className="grid4 plan-cards">
        <div className="card"><span className="stat">{launches}</span><span className="small"><strong>Steps to launch</strong> in {y.year}</span></div>
        <div className="card plan-late"><span className="stat">{y.missingPilots.length}</span><span className="small"><strong>Pilots missing</strong> — a pilot or test must start in {y.year} and none is linked</span></div>
        <div className="card plan-critical"><span className="stat">{y.lateQuestions.length}</span><span className="small"><strong>Cannot be resolved in time</strong> with the default durations, even if started now</span></div>
        <div className="card plan-none"><span className="stat">{y.toConfirm.length}</span><span className="small"><strong>Validation route to confirm</strong> — pilot, Commission act, guidance…</span></div>
      </div>

      <h2>Pilots and tests to launch in {y.year} without a linked pilot</h2>
      {y.missingPilots.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Quarter</th><th>Issue</th><th>ID</th><th>Question</th><th>Start</th><th>Resolve by</th><th>Validation route</th></tr></thead>
          <tbody>{y.missingPilots.map((s) => (
            <tr key={s.code}>
              <td>Q{Math.floor((Number(s.start.slice(5, 7)) - 1) / 3) + 1}</td>
              <td className="small">{s.parent} · {s.parentTitle}</td>
              <td className="code"><Link href={`/questions/${s.code}?month=${y.period}`}>{s.code}</Link></td>
              <td>{s.title}</td><td className="small">{s.start}</td><td className="small">{s.needBy}{s.late && <div className="warn-text">too late with default durations</div>}</td>
              <td className="small">{routeLabel(s.route)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>None: every pilot or test to launch in {y.year} has a linked pilot, or follows another route.</Empty>}
      <p className="small">If a question is validated by a Commission act, guidance, an authority decision or a standard rather than a pilot,
        set its <em>Validation route</em> (question page → Edit question). It then leaves this list.</p>

      <h2>To launch, quarter by quarter</h2>
      <div className="grid4 quarter-board">
        {y.quarters.map((q) => (
          <section key={q.n} className="card quarter" aria-label={q.label}>
            <h3>{q.label} <span className="small muted">({q.launches} to launch)</span></h3>
            {q.byKind.filter((k) => k.steps.length).map((k) => (
              <div key={k.kind}>
                <h4>{k.label} ({k.steps.length})</h4>
                {byIssue(k.steps).map((g) => <div key={g.parent}><div className="small issue-head">{g.parent} · {g.title}</div><ul className="small step-list">{g.steps.map((s) => <StepItem key={s.code + s.from} s={s} period={y.period} />)}</ul></div>)}
              </div>
            ))}
            {!q.launches && <p className="small muted">Nothing new to launch.</p>}
            {q.due.length > 0 && <>
              <h4>Must be resolved by the end of {q.label}</h4>
              <p className="small">{q.due.map((d, i) => <span key={d.code}>{i ? ", " : ""}<Link href={`/questions/${d.code}?month=${y.period}`}>{d.code}</Link>{d.late ? " (!)" : ""}</span>)}</p>
            </>}
          </section>
        ))}
      </div>

      <h2>Steps by month — {y.year}</h2>
      <YearGantt y={y} t={t} />

      <h2>How it is calculated</h2>
      <ul className="small">
        <li>Starting point: the status of each question in {y.period} (last closed month by default) and its earliest linked regulatory deadline, as on the <Link href={`/planning?month=${y.period}`}>back-planning</Link> page. Resolve by = deadline − {MARGIN_MONTHS} months.</li>
        <li>Steps and default durations: {ACTIONS.map(([, label], i) => `${label} (${Object.values(STEP_MONTHS)[i]} months)`).join(" → ")}. The status reached by each step gives the colour of its bar ({["candidate_solutions", "under_validation", "partially_resolved", "resolved"].map((c) => term(c)?.label).join(", ")}).</li>
        <li>A question still on time is planned as late as possible (its last step ends on the resolve-by date). A question already late is planned as early as possible, from the later of the day after {y.ref} and 1 January {y.year}; its steps are flagged when they end after the resolve-by date.</li>
        <li>“No pilot linked”: the validation step of a question whose route is a pilot or test (or not yet confirmed) and to which no pilot record is linked, directly or through a legacy question.</li>
        <li>{y.noDeadline} question(s) without a linked deadline are not planned. Default durations are an order of magnitude, not a forecast; no responsible party is assigned.</li>
      </ul>
    </>
  );
}
