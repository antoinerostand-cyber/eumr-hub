import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { dashboard } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, fmtDate, VBadge } from "@/components/ui";
import { monthStory, monthView, resolveMonth, stageTerms } from "@/lib/monthly";
import { backPlanning, planningStory } from "@/lib/planning";
import { listProposals } from "@/lib/proposals";
import { ImplementationMap } from "@/components/monthCharts";
import { DeadlineTimeline, PLAN_COLOUR } from "@/components/planningCharts";
import { YearGantt } from "@/components/YearGantt";
import { defaultYear, yearPlan } from "@/lib/yearPlan";
import { MonthPicker } from "@/components/MonthPicker";

/**
 * Landing page: where the questions stand (status), when they must be resolved (deadlines) and which are late.
 * Everything below the three charts is secondary. Same calculations as the Charts pack and the Back-planning page.
 */
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const { d, v, m, mv, p, yp, terms, wsRow, pending } = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, sp.month, user.roles);
    const wsRow = (await db.query<{ name: string; briefing: { topic: string; text: string }[] | null }>("select name, briefing from app.workspaces where key = app.current_ws()")).rows[0];
    const pr = await listProposals(db, ws);
    return {
      d: await dashboard(db), v: await loadVocab(db), m, terms: await stageTerms(db), wsRow,
      mv: m.period ? await monthView(db, m.period) : null, p: m.period ? await backPlanning(db, m.period) : null,
      yp: m.period ? await yearPlan(db, m.period, defaultYear(m.period)) : null,
      pending: pr.items.length + pr.newSolutions.length,
    };
  });
  const st = mv ? monthStory(mv, (c) => terms.stages.find((x) => x.code === c)?.label ?? c) : null;
  const t = d.totals;
  const advanced = mv ? (mv.stageCounts.partially_resolved ?? 0) + (mv.stageCounts.resolved ?? 0) : 0;
  return (
    <>
      {sp.denied && <p className="flash err">You do not have the role required for that page.</p>}
      <div className="dash-head">
        <div>
          <h1>EUMR implementation — {wsRow?.name ?? "Oil & Gas"}</h1>
          <p className="small muted">Regulation (EU) 2024/1787. Provisional editorial judgements on records you are authorised to read (data as of {fmtDate(t.as_of)}); not compliance findings, not for publication. <Link href="/about">Scope and method</Link></p>
        </div>
        {mv && <div className="dash-actions no-print"><MonthPicker months={m.months} current={mv.period} action="/" />
          <Link className="btn" href={`/charts?month=${mv.period}&c=1&c=6&c=7`}>Monthly report (3 charts, PDF)</Link></div>}
      </div>

      {mv && st && p ? (
        <>
          <div className="kpis" aria-label="Key figures">
            <Link className="kpi" href={`/planning?month=${mv.period}&show=late`} style={{ borderLeftColor: PLAN_COLOUR.late }}><span className="stat">{p.counts.late}</span><span>late: should already have started to meet their regulatory deadline</span></Link>
            <Link className="kpi" href={`/planning?month=${mv.period}&show=critical`} style={{ borderLeftColor: PLAN_COLOUR.critical }}><span className="stat">{p.counts.critical}</span><span>on the critical path: not late yet, but must start within 3 months</span></Link>
            <Link className="kpi" href={`/charts?month=${mv.period}&c=1`}><span className="stat">{advanced}</span><span>partially resolved or resolved</span></Link>
            <Link className="kpi" href="/review/proposals"><span className="stat">{pending}</span><span>proposals awaiting validation</span></Link>
          </div>

          <section className="dash-section">
            <div className="dash-title"><h2>1 · Status of each question</h2><Link className="small" href={`/charts?month=${mv.period}`}>All charts and PDF →</Link></div>
            <p className="story">{st.map}</p>
            <ImplementationMap v={mv} t={terms} />
          </section>

          <section className="dash-section">
            <div className="dash-title"><h2>2 · Deadlines and back-planning</h2><Link className="small" href={`/planning?month=${mv.period}`}>Back-planning table →</Link></div>
            <p className="story">{planningStory(p)}</p>
            <DeadlineTimeline p={p} t={terms} />
          </section>

          <section className="dash-section">
            <div className="dash-title"><h2>3 · Steps by month — {yp!.year}</h2><Link className="small" href={`/planning/year?month=${mv.period}&year=${yp!.year}`}>Year plan: what to launch each quarter →</Link></div>
            <YearGantt y={yp!} t={terms} />
          </section>
        </>
      ) : <p className="unknown">No review month is available to you yet.</p>}

      {ws === "coal" && wsRow?.briefing?.length ? (
        <details className="dash-more">
          <summary>Synthèse (coal register, 30 Nov 2026)</summary>
          <dl className="kv">{wsRow.briefing.map((b) => [<dt key={b.topic + "t"}>{b.topic}</dt>, <dd key={b.topic + "d"}>{b.text}</dd>])}</dl>
        </details>
      ) : null}

      <section className="dash-section dash-secondary">
        <h2>In the workspace</h2>
        <p className="counts small">
          {[["issues", t.issues, "/issues"], ["questions", t.sub_issues, "/issues?expand=1"], ["solutions", t.solutions, "/solutions"], ["pilots", t.pilots, "/pilots"],
            ["sources", t.sources, "/evidence"], ["evidence items", t.evidence, "/evidence?tab=items"], ["role mappings (suggested)", t.roles, "/organisations/roles"],
            ["written regulatory decisions", t.decisions, "/pilots"]].map(([l, n, href]) => <Link key={String(l)} href={String(href)}><strong>{String(n)}</strong> {l}</Link>)}
        </p>
        <div className="grid2">
          <div>
            <h3>Pilots and regulatory acceptance</h3>
            {d.pilots.length ? (
              <ul className="small">{d.pilots.map((pl) => <li key={pl.code}><Link href={`/pilots/${pl.code}`}>{pl.code} {pl.title}</Link> — <VBadge v={v} vocab="maturity" code={pl.maturity} /> <VBadge v={v} vocab="regulatory_status" code={pl.regulatory_status} /></li>)}</ul>
            ) : <Empty>No accessible pilots.</Empty>}
            <h3>Open investigation actions</h3>
            {d.actions.length ? (
              <ul className="small">{d.actions.map((a) => <li key={a.code}><span className="code">{a.code}</span> {a.issue_code && <Link href={`/issues/${a.issue_code}`}>#{a.issue_code}</Link>} {a.question} <span className="muted">({a.priority}{a.due_date ? `, due ${fmtDate(a.due_date)}` : ""})</span></li>)}</ul>
            ) : <Empty>No open actions. <Link href="/actions">Create one</Link>.</Empty>}
          </div>
          <div>
            <h3>Recent changes</h3>
            {d.recent.length ? <ul className="small">{d.recent.map((r, i) => <li key={i}>{fmtDate(r.at)} · {r.display_name} · {r.table_name} {r.label}</li>)}</ul> : <Empty>No edits since import.</Empty>}
            <p className="small"><Link href="/changes">All changes →</Link></p>
          </div>
        </div>
        <details className="dash-more">
          <summary>How to read the status of a question</summary>
          <dl className="kv">
            {terms.stages.map((s) => [<dt key={s.code + "t"}><span className="badge stage" style={{ background: s.fill, color: s.text }}>{s.label}</span></dt>, <dd key={s.code + "d"}>{s.definition}</dd>])}
          </dl>
        </details>
      </section>
    </>
  );
}
