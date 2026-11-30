import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requestWorkspace, withUser } from "@/lib/db";
import { dashboard, listCommunities } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, fmtDate, VBadge } from "@/components/ui";
import { monthStory, monthView, resolveMonth, stageTerms } from "@/lib/monthly";
import { StageByCommunity } from "@/components/monthCharts";
import { MonthPicker } from "@/components/MonthPicker";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const ws = await requestWorkspace();
  const { d, v, m, mv, terms, wsRow } = await withUser(user.id, async (db) => {
    const m = await resolveMonth(db, sp.month, user.roles);
    const wsRow = (await db.query<{ name: string; briefing: { topic: string; text: string }[] | null }>("select name, briefing from app.workspaces where key = app.current_ws()")).rows[0];
    return { d: await dashboard(db), v: await loadVocab(db), communities: await listCommunities(db), m, mv: m.period ? await monthView(db, m.period) : null, terms: await stageTerms(db), wsRow };
  });
  const isCoal = ws === "coal";
  const st = mv ? monthStory(mv, (c) => terms.stages.find((x) => x.code === c)?.label ?? c) : null;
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
        Figures are calculated live from records <em>you</em> are authorised to read (data as of {fmtDate(t.as_of)}). All statuses are provisional editorial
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
          <h2>Status of the questions — {mv.period}{mv.status === "draft" ? " (draft)" : ""}</h2>
          <MonthPicker months={m.months} current={mv.period} action="/" />
          <p className="story">{st.map}</p>
          <StageByCommunity v={mv} t={terms} />
          <div className="grid2">
            <div className="card">{st.gaps} <Link href={`/charts?month=${mv.period}&c=5`}>Details</Link></div>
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


      <div className="grid2">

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

      <h2>How to read the status of a question</h2>
      <dl className="kv">
        {terms.stages.map((s) => [<dt key={s.code + "t"}><span className="badge stage" style={{ background: s.fill, color: s.text }}>{s.label}</span></dt>, <dd key={s.code + "d"}>{s.definition}</dd>])}
      </dl>
    </>
  );
}
