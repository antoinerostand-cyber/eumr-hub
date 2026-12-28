import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canPropose, requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { compare, monthView, prevPeriod, questionHistory, resolveMonth, stageTerms } from "@/lib/monthly";
import { recordMeta } from "@/lib/queries";
import { instrumentsForQuestion, lbl as actLbl, STATUS as ACT_STATUS } from "@/lib/acts";
import { computedOf, computedStatuses } from "@/lib/computedStatus";
import { pendingOn } from "@/lib/changeProposals";
import { ProposeLink } from "@/components/proposals";
import { loadVocab } from "@/lib/vocab";
import { RecordPanel } from "@/components/forms";
import { Empty, Flash, SourceList, Text, type SP } from "@/components/ui";
import { MonthPicker } from "@/components/MonthPicker";

export default async function QuestionPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const q = (await db.query(`select s.*, i.code as parent_code, i.title as parent_title, c.name as community from app.sub_issues s
      join app.issues i on i.id = s.parent_issue_id join app.communities c on c.id = i.lead_community_id
      where s.code = $1 and s.taxonomy_version = app.active_taxonomy()`, [code])).rows[0];
    if (!q) {
      const legacy = (await db.query(`select 1 from app.sub_issues where code = $1 and taxonomy_version <> app.active_taxonomy()`, [code])).rowCount;
      return legacy ? { legacyOnly: true as const } : null;
    }
    await switchWorkspace(db, q.workspace);
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    const mv = m.period ? await monthView(db, m.period) : null;
    const row = mv?.rows.find((r) => r.id === q.id) ?? null;
    const components = (await db.query(`select l.label_27nov, l.first_review, l.final_code, l.reasoning, l.sources, a.code, a.title, a.success_criterion
      from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id where l.active_sub_issue_id = $1 order by a.code`, [q.id])).rows;
    // records linked to this question or (aliases) to its legacy predecessors
    const ids = [q.id];
    const legacyIds = (await db.query(`select legacy_sub_issue_id as id, a.code from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id where l.active_sub_issue_id = $1`, [q.id])).rows;
    const allIds = [...ids, ...legacyIds.map((x) => x.id)];
    const viaCode = (sid: string) => legacyIds.find((x) => x.id === sid)?.code ?? null;
    const evidence = (await db.query(`select l.sub_issue_id, l.stance, e.code, e.claim from app.evidence_links l join app.evidence_items e on e.id = l.evidence_id where l.sub_issue_id = any($1::uuid[]) order by e.code`, [allIds])).rows;
    const sources = (await db.query(`select distinct on (s.code, l.sub_issue_id) l.sub_issue_id, s.code, s.title from app.sub_issue_sources l join app.sources s on s.id = l.source_id where l.sub_issue_id = any($1::uuid[]) order by s.code`, [allIds])).rows;
    const solutions = (await db.query(`select l.sub_issue_id, l.coverage, so.code, so.title from app.solution_issue_links l join app.solutions so on so.id = l.solution_id where l.sub_issue_id = any($1::uuid[])`, [allIds])).rows;
    return { q, m, mv, row, components, evidence, sources, solutions, viaCode, history: await questionHistory(db, q.id), acts: await instrumentsForQuestion(db, q.id), computed: computedOf(await computedStatuses(db, [q.id]), q.id), t: await stageTerms(db), meta: await recordMeta(db, q.id), pending: await pendingOn(db, q.id), v: await loadVocab(db) };
  });
  if (!data) notFound();
  if ("legacyOnly" in data) redirect(`/sub-issues/${code}`);
  const { q, mv, row, t } = data;
  const st = (c: string) => t.stages.find((x) => x.code === c);
  const o = row?.obs ?? null;
  const isReviewer = user.roles.some((r) => ["reviewer", "researcher", "coordinator"].includes(r));
  const stage = st(row?.stage ?? "X");
  return (
    <>
      <p className="small"><Link href={`/issues/${q.parent_code}`}>#{q.parent_code} {q.parent_title}</Link> · {q.community} · {q.workspace === "coal" ? "Coal workspace" : "Oil & Gas workspace (taxonomy v03)"}</p>
      <h1><span className="code">{q.code}</span> {q.title}</h1>
      <Flash sp={sp} />
      {!q.active && <p className="retired-banner"><strong>No longer an active question here.</strong> {q.retired_note} The monthly history below is kept for reference; this question is not counted in charts.</p>}
      {q.scope_text && <p className="small">Scope: {q.scope_text}</p>}
      <div className="actions no-print">
        {canPropose(user) && q.active && <ProposeLink kind="question" code={q.code} pending={data.pending} />}
        {Number(data.meta?.my_level) >= 2 && <Link className="btn secondary" href={`/edit/question/${q.id}`}>Edit question</Link>}
      </div>
      {mv && <MonthPicker months={data.m.months} current={mv.period} action={`/questions/${q.code}`} />}
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Success criterion</dt><dd><Text>{q.success_criterion}</Text></dd>
            {q.evidence_basis && <><dt>Evidence quality / basis</dt><dd><Text>{q.evidence_basis}</Text></dd></>}
            {q.regulatory_status_text && <><dt>Regulatory status (recorded)</dt><dd><Text>{q.regulatory_status_text}</Text></dd></>}
            {q.assessment_text && <><dt>Assessment and remaining evidence</dt><dd><Text>{q.assessment_text}</Text></dd></>}
            {q.source_urls && <><dt>Review sources</dt><dd><SourceList text={q.source_urls} /></dd></>}
            {q.potential_contributors && <><dt>Potential contributors</dt><dd><Text>{q.potential_contributors}</Text></dd></>}
            {data.components.length > 1 && <><dt>Merged components</dt><dd className="small">This question merges {data.components.map((c) => c.code).join(" + ")} (taxonomy v02). Each original criterion is retained below.</dd></>}
          </dl>

          <h2>{mv ? `Implementation ${mv.period}` : "Implementation"}{mv?.status === "draft" ? " (draft month)" : ""}</h2>
          {row ? (
            <>
              <p><span className="badge stage" style={{ background: stage?.fill, color: stage?.text, fontSize: 14 }}>{stage?.label}</span>{o?.setting && <> · <strong>{o.setting}</strong></>}</p>
              <p className="small">From linked records: <span className="badge stage" style={{ background: st(data.computed.status)?.fill, color: st(data.computed.status)?.text }}>{st(data.computed.status)?.label}</span>{" "}
                {data.computed.basis.length ? <span className="muted">({data.computed.basis.map((b) => `${b.kind} ${b.code}`).join(", ")})</span> : <span className="muted">(no linked solution, pilot, evidence or decision)</span>}
                {" "}<Link href={`/charts/check?month=${mv!.period}`}>status check</Link></p>
              <p className="cmp">Compared with {mv!.prevPeriod}: {row.comparison}{(row.comparison === "Progressed" || row.comparison === "Regressed") && row.prev ? ` (${st(row.prev.readiness ?? "X")?.label} → ${stage?.label})` : ""}</p>
              {o ? (
                <dl className="kv">
                  <dt>What we observed</dt><dd><Text>{o.observed_milestone}</Text></dd>
                  <dt>What to check next</dt><dd><Text>{o.next_milestone}</Text></dd>
                  <dt>Sources</dt><dd><SourceList text={o.sources} /></dd>
                  <dt>Review date</dt><dd>{o.review_date ?? <span className="unknown">not recorded</span>}{o.reviewer_name ? ` · recorded by ${o.reviewer_name}` : ""}{o.owner_name || o.owner_text ? ` · owner ${o.owner_name ?? o.owner_text}` : ""}</dd>
                  {o.movement_note && <><dt>Note</dt><dd><Text>{o.movement_note}</Text></dd></>}
                  {o.corrects_id && <><dt>Correction</dt><dd>Corrected record: {o.correction_reason}</dd></>}
                </dl>
              ) : row.carried ? <Empty>Not yet reviewed in {mv!.period} (review in progress). Latest earlier status: {st(row.carried.readiness ?? "X")?.label} ({row.carried.period}).</Empty>
                : <Empty>No review recorded for {mv!.period}{" "}(not assessed). Nothing is carried forward into a closed month.</Empty>}
              {isReviewer && mv && <p><Link className="btn" href={`/monthly/${mv.period}/${q.code}`}>{mv.status === "closed" ? "Record a correction" : o ? "Edit this month's review" : "Review this question"}</Link></p>}
            </>
          ) : <Empty>No review month available.</Empty>}

          <h2>Monthly history</h2>
          {data.history.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Month</th><th>Status · setting</th><th>Observed / next to check</th><th>Movement</th><th>Recorded</th></tr></thead>
              <tbody>{data.history.map((h, k) => {
                const prev = data.history.find((x) => x.is_current && x.period === prevPeriod(h.period)) ?? null;
                const cmp = h.is_current ? compare(h, prev).comparison : "superseded";
                return (
                  <tr key={k} style={h.is_current ? {} : { opacity: 0.6 }}><td>{h.period}{!h.is_current && <div className="small">superseded by a correction</div>}</td>
                    <td><span className="badge stage" style={{ background: st(h.readiness ?? "X")?.fill, color: st(h.readiness ?? "X")?.text }}>{st(h.readiness ?? "X")?.label}</span><div className="small">{h.setting}</div></td><td className="small">{h.observed_milestone}<div className="muted">Next: {h.next_milestone}</div></td>
                    <td className="small">{cmp}{h.corrects_id ? ` · correction: ${h.correction_reason}` : ""}<div className="muted">{h.movement_note}</div></td>
                    <td className="small">{new Date(h.recorded_at).toISOString().slice(0, 10)}{h.reviewer_name ? ` · ${h.reviewer_name}` : ""}</td></tr>
                );
              })}</tbody>
            </table></div>
          ) : <Empty>No observation recorded.</Empty>}

          {data.acts.length > 0 && <>
            <h2>Commission acts that will settle this question</h2>
            <ul>{data.acts.map((x: { code: string; title: string; status: string; due_date: string | null; rationale: string | null }) => (
              <li key={x.code}><Link href={`/acts/${x.code}`}>{x.code} {x.title}</Link> <span className="small muted">— {actLbl(ACT_STATUS, x.status)}{x.due_date ? `, due ${new Date(x.due_date).toISOString().slice(0, 10)}` : ""}. {x.rationale}</span></li>
            ))}</ul>
          </>}

          <h2>Components and lineage (taxonomy v02 → v03)</h2>
          {data.components.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Legacy ID</th><th>Original question and test</th><th>Review note</th></tr></thead>
              <tbody>{data.components.map((c) => (
                <tr key={c.code}><td className="code"><Link href={`/sub-issues/${c.code}`}>{c.code}</Link></td><td>{c.title}<div className="small muted">{c.success_criterion}</div></td>
                  <td className="small">{c.reasoning}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No legacy predecessor.</Empty>}

          <h2>Linked records (including those attached to legacy predecessors)</h2>
          <h3>Sources</h3>
          {data.sources.length ? <ul className="small">{data.sources.map((s, k) => <li key={k}><Link href={`/evidence/sources/${s.code}`}>{s.code}</Link> {s.title} {data.viaCode(s.sub_issue_id) && <span className="muted">(via legacy {data.viaCode(s.sub_issue_id)})</span>}</li>)}</ul> : <Empty>None.</Empty>}
          <h3>Evidence items</h3>
          {data.evidence.length ? <ul className="small">{data.evidence.map((e, k) => <li key={k}><Link href={`/evidence/items/${e.code}`}>{e.code}</Link> [{e.stance}] {e.claim} {data.viaCode(e.sub_issue_id) && <span className="muted">(via legacy {data.viaCode(e.sub_issue_id)})</span>}</li>)}</ul> : <Empty>None.</Empty>}
          <h3>Solutions</h3>
          {data.solutions.length ? <ul className="small">{data.solutions.map((s, k) => <li key={k}><Link href={`/solutions/${s.code}`}>{s.code}</Link> {s.title} ({s.coverage}) {data.viaCode(s.sub_issue_id) && <span className="muted">(via legacy {data.viaCode(s.sub_issue_id)})</span>}</li>)}</ul> : <Empty>None linked at question level.</Empty>}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={data.meta} v={data.v} returnTo={`/questions/${q.code}`} /></div>
      </div>
    </>
  );
}
