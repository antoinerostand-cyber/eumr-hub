import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { actorRows } from "@/lib/actors";
import { monthStory, monthView, resolveMonth, stageTerms } from "@/lib/monthly";
import { FamilyStages, ImplementationMap, MonthTable, MovementChart, RoleMatrixV04, StageByCommunity } from "@/components/monthCharts";
import { MonthPicker } from "@/components/MonthPicker";
import { DeadlineTimeline, LateList } from "@/components/planningCharts";
import { backPlanning, planningStory } from "@/lib/planning";
import { defaultYear, yearPlan } from "@/lib/yearPlan";
import { YearGantt } from "@/components/YearGantt";
import { monthDecisions } from "@/lib/changeProposals";
import { MonthChanges } from "@/components/proposals";
import { PrintButton } from "@/components/PrintButton";
import { qs, type SP } from "@/components/ui";

const CHARTS = [
  { id: "1", title: "Status of each question" },
  { id: "2", title: "Status by lead community" },
  { id: "3", title: "Actor families and proposed roles (issue level)" },
  { id: "4", title: "Status of the questions each actor family is involved in" },
  { id: "5", title: "Movement since the previous month" },
  { id: "6", title: "Regulatory deadlines and back-planning" },
  { id: "7", title: "Late and critical questions" },
  { id: "8", title: "Steps by month (year plan)" },
  { id: "9", title: "Changes validated this month" },
] as const;

export default async function ChartsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const chosen = ([] as string[]).concat(sp.c ?? []);
  const include = new Set(chosen.length ? chosen : CHARTS.map((c) => c.id));
  const subtitle = typeof sp.subtitle === "string" ? sp.subtitle.slice(0, 200) : "";
  const ws = await requestWorkspace();
  const wsName = ws === "coal" ? "Coal" : "Oil & Gas";
  const data = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    if (!m.period) return { m, v: null, t: await stageTerms(db), rows: [], issueCount: 0, p: null, yp: null, ch: [] };
    return { m, v: await monthView(db, m.period), t: await stageTerms(db), rows: await actorRows(db), p: await backPlanning(db, m.period), yp: await yearPlan(db, m.period, defaultYear(m.period)), ch: await monthDecisions(db, m.period), issueCount: Number((await db.query("select count(*) from app.issues where workspace = app.current_ws() and active")).rows[0].count) };
  });
  const { m, v, t } = data;
  if (!v) return <><h1>Charts — {wsName}</h1><p className="unknown">No review month is available to you yet.</p></>;
  const label = (c: string) => t.stages.find((s) => s.code === c)?.label ?? c;
  const st = monthStory(v, label);
  const body: Record<string, React.ReactNode> = {
    "1": <><ImplementationMap v={v} t={t} /><MonthTable v={v} t={t} /></>,
    "2": <StageByCommunity v={v} t={t} />,
    "3": <RoleMatrixV04 rows={data.rows} issueCount={data.issueCount} />,
    "4": <FamilyStages v={v} t={t} rows={data.rows} />,
    "5": <MovementChart v={v} t={t} />,
    "6": data.p ? <DeadlineTimeline p={data.p} t={t} /> : null,
    "8": data.yp ? <><YearGantt y={data.yp} t={t} /><p className="small no-print"><Link href={`/planning/year?month=${v.period}&year=${data.yp.year}`}>Year plan: what to launch each quarter →</Link></p></> : null,
    "9": <MonthChanges rows={data.ch} t={t} />,
    "7": data.p ? <><LateList p={data.p} t={t} /><p className="small no-print"><Link href={`/planning?month=${v.period}`}>Back-planning table and Excel export →</Link></p></> : null,
  };
  const ps = data.p ? planningStory(data.p) : "";
  const story: Record<string, string> = { "1": st.map, "2": st.community, "3": "Issue-level map of who is proposed for each role. It is a static baseline, not a monthly measure.", "4": st.fieldwork, "5": st.gaps,
    "9": data.ch.length ? `${data.ch.length} change(s) proposed and validated in ${v.period}, on ${new Set(data.ch.map((c) => c.code)).size} question(s) or issue(s).` : `No proposed change was validated in ${v.period}.`,
    "6": ps, "8": data.yp ? `${data.yp.year}: ${data.yp.quarters.map((q) => `${q.launches} step(s) to launch in ${q.label}`).join(", ")}; ${data.yp.missingPilots.length} pilot(s) or test(s) to launch without a linked pilot; ${data.yp.lateQuestions.length} question(s) cannot be resolved in time with the default durations.` : "", "7": data.p ? `One bar per late or critical question, margin in months (latest start date compared with the end of ${v.period}).` : "" };
  return (
    <div className="chart-pack">
      <div className="no-print">
        <h1>Charts — {wsName}</h1>
        <MonthPicker months={m.months} current={v.period} action="/charts" />
        <form className="filters" method="get">
          <input type="hidden" name="month" value={v.period} />
          <fieldset><legend className="small">Include in the PDF</legend>
            <div className="checks">{CHARTS.map((c) => <label key={c.id}><input type="checkbox" name="c" value={c.id} defaultChecked={include.has(c.id)} /> {c.id}. {c.title}</label>)}</div>
          </fieldset>
          <label>Subtitle (optional)<input name="subtitle" defaultValue={subtitle} size={36} /></label>
          <button type="submit" className="secondary">Update</button>
          <PrintButton />
          <a className="btn secondary" href={`/export/month${qs({ month: v.period, format: "xlsx" })}`}>Export month (XLSX)</a>
          <a className="btn secondary" href={`/export/month${qs({ month: v.period, format: "csv" })}`}>CSV</a>
        </form>
        <p className="small"><Link href={`/charts/check?month=${v.period}`}>Status check: chosen statuses compared with the linked records →</Link></p>
        <p className="small muted">Print: “Save as PDF”. The same calculation feeds the charts, these sentences, the PDF and the exports.</p>
      </div>

      <header className="report">
        <div className="masthead"><div className="rp">ROSTAND PARTNERS</div><div className="tag">Strategic Advisory · AI • Space • Energy • Climate • Geopolitics</div></div>
        <h2 style={{ border: 0, fontSize: "1.4rem" }}>EUMR implementation ({wsName}) — monthly review {v.period}</h2>
        {subtitle && <p><strong>{subtitle}</strong></p>}
        <p className="small">Period {v.period}{v.status === "draft" ? " (DRAFT — not closed)" : ""} · compared with {v.prevPeriod}{v.prevStatus ? "" : " (no review on record)"} · coverage {v.assessed}/{v.total} active questions · generated for {user.displayName}</p>
        <div className="confidential">CONFIDENTIAL – for discussion. Statuses describe how far each question has been addressed, and where; they are not a compliance determination or proof of emission reductions.</div>
        <h3>What the data says</h3>
        <ol className="key-messages">{CHARTS.filter((c) => include.has(c.id) && c.id !== "3" && c.id !== "7").map((c) => <li key={c.id}><strong>{c.title}.</strong> {story[c.id]}</li>)}</ol>
      </header>

      {CHARTS.filter((c) => include.has(c.id)).map((c) => (
        <section key={c.id} className={`chart-section ${c.id === "7" && include.has("6") ? "" : "pagebreak"} ${c.id === "1" ? "map-section" : ""}`}>
          <h2>{c.id}. {c.title} — {v.period}</h2>
          <p className="story">{story[c.id]}</p>
          {body[c.id]}
        </section>
      ))}
      <section className="chart-section small muted">
        <h2>Notes</h2>
        <ul>
          <li>Colour = status of the question for the month, on one scale: Open · Candidate solutions · Under validation · Partially resolved · Resolved (Resolved requires regulatory acceptance where it is needed); grey = not reviewed this month.</li>
          <li>Movement compares each question with the immediately preceding calendar month (progressed / stable / regressed); nothing is carried forward into an unreviewed month.</li>
          <li>Counts are distinct active questions visible to the author of this pack. Questions in fieldwork are not pilots: several can belong to one pilot.</li>
          <li>Back-planning (charts 6–7): resolve by = earliest linked regulatory deadline − 6 months; time needed = default step durations from the status of the month (3/6/6/3 months); deadlines from the agreed amendment are not binding until published in the Official Journal. No responsible party is assigned.</li>
          <li>Actor families are a provisional grouping of the role map ({ws === "coal" ? "coal register, 30 Nov" : "27 Nov baseline"}).</li>
        </ul>
        <p className="no-print"><Link href="/monthly">Monthly review →</Link></p>
      </section>
    </div>
  );
}
