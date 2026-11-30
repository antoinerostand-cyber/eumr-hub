import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { dashboard, listCommunities } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, fmtDate, Readiness, VBadge } from "@/components/ui";
import { monthStory, monthView, resolveMonth, stageTerms } from "@/lib/monthly";
import { StageByCommunity } from "@/components/monthCharts";
import { MonthPicker } from "@/components/MonthPicker";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const { d, v, communities, m, mv, terms, wsRow } = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, sp.month, user.roles);
    const wsRow = (await db.query<{ name: string; briefing: { topic: string; text: string }[] | null }>("select name, briefing from app.workspaces where key = app.current_ws()")).rows[0];
    return { d: await dashboard(db), v: await loadVocab(db), communities: await listCommunities(db), m, mv: m.period ? await monthView(db, m.period) : null, terms: await stageTerms(db), wsRow };
  });
  const isCoal = ws === "coal";
  const st = mv ? monthStory(mv, (c) => terms.stages.find((x) => x.code === c)?.label ?? c) : null;
  const states = (v.get("readiness") ?? []).filter((t) => t.code !== "not_assessed");
  const cell = (comm: string, r: string) => d.byCommunity.find((x) => x.code === comm && x.readiness === r)?.n ?? 0;
  const t = d.totals;
  return (
    <>
      {sp.denied && <p className="flash err">You do not have the role required for that page.</p>}
      <h1>EUMR implementation — {wsRow?.name ?? "Oil & Gas"}</h1>
      <p className="lede">
        The EU Methane Regulation (Regulation (EU) 2024/1787) requires operators, importers, verifiers and authorities to turn methane
        obligations into practice. This workspace connects existing research, regulation, industrial experience and pilots issue by issue,
        to show what is known, what remains unproven and where evidence is still needed. <strong>Public conclusions are separate from protected evidence:</strong>{" "}
        nothing here is published, and every record is private by default. <Link href="/about">Scope, method and status semantics</Link>.
      </p>
      <p className="notice">
        Figures are calculated live from records <em>you</em> are authorised to read (data as of {fmtDate(t.as_of)}). All readiness values are provisional editorial
        judgements, not compliance findings. An empty cell means no linked accessible record — not that no solution exists.
      </p>

      <div className="grid4" aria-label="Record counts">
        {[
          ["Implementation issues", t.issues, "/issues"], ["Active questions", t.sub_issues, "/issues?expand=1"],
          ["Stakeholder role mappings (suggested, not confirmed)", t.roles, "/organisations/roles"], ["Solutions & research leads", t.solutions, "/solutions"],
          ["Pilots (distinct pilot records)", t.pilots, "/pilots"], ["Sources", t.sources, "/evidence"], ["Evidence items", t.evidence, "/evidence?tab=items"],
          ["Documented regulatory decisions", t.decisions, "/pilots"],
        ].map(([l, n, href]) => (
          <div className="card" key={String(l)}><Link className="stat" href={String(href)}>{String(n)}</Link><span className="small muted">{l}</span></div>
        ))}
      </div>

      {mv && st ? (
        <section>
          <h2>Implementation stage — {mv.period}{mv.status === "draft" ? " (draft)" : ""}</h2>
          <MonthPicker months={m.months} current={mv.period} action="/" />
          <p className="story">{st.map}</p>
          <StageByCommunity v={mv} t={terms} />
          <div className="grid2">
            <div className="card"><strong>{mv.routeUnresolved.length}</strong> route unresolved (G) · <strong>{mv.openCondition.length}</strong> open condition (N1) — overlapping sets, not additive. <Link href={`/charts?month=${mv.period}&c=5`}>Details</Link></div>
            <div className="card">{st.fieldwork}</div>
          </div>
          <p className="small"><Link href={`/charts?month=${mv.period}`}>All five charts and PDF →</Link> · <Link href="/monthly">Monthly review →</Link></p>
        </section>
      ) : <p className="unknown">No review month is available to you yet.</p>}

      {isCoal && wsRow?.briefing?.length ? (
        <section>
          <h2>Synthèse (coal register, 30 Nov 2026)</h2>
          <dl className="kv">{wsRow.briefing.map((b) => [<dt key={b.topic + "t"}>{b.topic}</dt>, <dd key={b.topic + "d"}>{b.text}</dd>])}</dl>
        </section>
      ) : null}

      {!isCoal && <>
      <h2>Issue readiness — 27 Nov baseline (historical)</h2>
      <p className="small muted">Issue-level editorial readiness from the 27 Nov register. Kept for reference; it is not part of the monthly implementation calculation.</p>
      <div className="table-wrap">
        <table>
          <caption className="skip">Number of issues per readiness state and lead community</caption>
          <thead><tr><th scope="col">Lead community</th>{states.map((s) => <th key={s.code} className="num" scope="col" title={s.definition ?? ""}>{s.label}</th>)}<th className="num" scope="col">Total</th></tr></thead>
          <tbody>
            {communities.map((c) => (
              <tr key={c.code}>
                <th scope="row"><Link href={`/communities/${c.code}`}>{c.name}</Link></th>
                {states.map((s) => {
                  const n = cell(c.code, s.code);
                  return <td key={s.code} className="num">{n ? <Link href={`/issues?community=${c.code}&readiness=${s.code}`}>{n}</Link> : <span className="muted">0</span>}</td>;
                })}
                <td className="num"><Link href={`/issues?community=${c.code}`}>{c.issue_count}</Link></td>
              </tr>
            ))}
            <tr>
              <th scope="row">Total</th>
              {states.map((s) => {
                const n = communities.reduce((a, c) => a + cell(c.code, s.code), 0);
                return <td key={s.code} className="num">{n ? <Link href={`/issues?readiness=${s.code}`}>{n}</Link> : 0}</td>;
              })}
              <td className="num"><Link href="/issues">{t.issues}</Link></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="small muted">Sub-issue readiness (separate dimension; parent readiness is not an average):{" "}
        {d.subReadiness.map((r) => <span key={r.readiness}><Readiness v={v} code={r.readiness} approval="approved" /> {r.n} &nbsp;</span>)}
      </p>

      </>}

      <div className="grid2">
        {!isCoal && <section>
          <h2>Unresolved priorities</h2>
          <p className="small muted">Open issues first, then candidate-solution issues by workbook impact (1–4). Impact/effort are prioritisation inputs, not a score.</p>
          <ul>
            {d.priorities.map((p) => (
              <li key={p.code}><Link href={`/issues/${p.code}`}><span className="code">#{p.code}</span> {p.title}</Link> <Readiness v={v} code={p.readiness} />
                <span className="small muted"> impact {p.impact ?? "?"} · effort {p.effort ?? "?"}</span><br /><span className="small">{p.investigation_priority}</span></li>
            ))}
          </ul>
        </section>}
        <section>
          <h2>Pilots and regulatory acceptance</h2>
          {d.pilots.length ? (
            <ul>{d.pilots.map((p) => <li key={p.code}><Link href={`/pilots/${p.code}`}>{p.code} {p.title}</Link> — <VBadge v={v} vocab="maturity" code={p.maturity} /> <VBadge v={v} vocab="regulatory_status" code={p.regulatory_status} /> <span className="small muted">results: {p.results_status.replaceAll("_", " ")}</span></li>)}</ul>
          ) : <Empty>No accessible pilots.</Empty>}
          <p className="small muted">{t.decisions} written regulatory decision(s) recorded. “Validation sought” is not acceptance.</p>
          <h2>Upcoming investigation actions</h2>
          {d.actions.length ? (
            <ul>{d.actions.map((a) => <li key={a.code}><span className="code">{a.code}</span> {a.issue_code && <Link href={`/issues/${a.issue_code}`}>#{a.issue_code}</Link>} {a.question} <span className="small muted">({a.priority}{a.due_date ? `, due ${fmtDate(a.due_date)}` : ""})</span></li>)}</ul>
          ) : <Empty>No open actions recorded yet. Each issue lists its next validation test; <Link href="/actions">create actions</Link> to assign them.</Empty>}
          <h2>Recent authorised changes</h2>
          {d.recent.length ? <ul className="small">{d.recent.map((r, i) => <li key={i}>{fmtDate(r.at)} · {r.display_name} · {r.table_name} {r.label}</li>)}</ul> : <Empty>No edits since import.</Empty>}
        </section>
      </div>

      {!isCoal && <>
      <h2>How to read readiness</h2>
      <dl className="kv">
        {(v.get("readiness") ?? []).map((s) => [<dt key={s.code + "t"}><Readiness v={v} code={s.code} approval="approved" /></dt>, <dd key={s.code + "d"}>{s.definition}</dd>])}
      </dl>
      </>}
    </>
  );
}
