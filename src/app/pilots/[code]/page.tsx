import Link from "next/link";
import { notFound } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Flash, Text, VBadge, VList, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";
import { createChallenge } from "@/server/actions";

export default async function PilotPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const p = (await db.query("select * from app.pilots where code = $1", [code])).rows[0];
    if (!p) return null;
    const q = async (sql: string) => (await db.query(sql, [p.id])).rows;
    const [solutions, issues, decisions, challenges] = await Promise.all([
      q(`select l.id as link_id, s.code, s.title from app.pilot_solutions l join app.solutions s on s.id = l.solution_id where l.pilot_id = $1`),
      q(`select l.id as link_id, i.code, i.title from app.pilot_issues l join app.issues i on i.id = l.issue_id where l.pilot_id = $1 order by i.code`),
      q(`select * from app.regulatory_decisions where pilot_id = $1`),
      q(`select * from app.challenges where pilot_id = $1 order by code desc`),
    ]);
    return { p, solutions, issues, decisions, challenges, meta: await recordMeta(db, p.id), v: await loadVocab(db), issueOpts: await options(db, "issue"), solOpts: await options(db, "solution") };
  });
  if (!data) notFound();
  const { p, v, meta } = data;
  const here = `/pilots/${p.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  const written = data.decisions.filter((d) => d.decision_kind === "written_decision");
  return (
    <>
      <p className="small"><Link href="/pilots">Pilots</Link></p>
      <h1><span className="code">{p.code}</span> {p.title}</h1>
      <Flash sp={sp} />
      <p className="notice">
        Status: <VBadge v={v} vocab="maturity" code={p.maturity} /> · evidence <VList v={v} vocab="evidence_quality" codes={p.evidence_quality} /> · regulatory <VBadge v={v} vocab="regulatory_status" code={p.regulatory_status} />.{" "}
        {written.length === 0 && <strong>No written authority decision is recorded; this pilot is not shown as accepted.</strong>}{" "}
        Environmental effect: <VBadge v={v} vocab="environmental_effect" code={p.environmental_effect} /> — not evidence of global emission reductions.
      </p>
      <div className="actions">{canEdit && <Link className="btn" href={`/edit/pilot/${p.id}`}>Edit</Link>}<Link className="btn secondary" href={`/pilots/compare?c=${p.code}`}>Compare</Link></div>
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Objective</dt><dd><Text>{p.objective}</Text></dd>
            <dt>Products / chain</dt><dd><VList v={v} vocab="product" codes={p.products} /> · <Text>{p.chain_configuration}</Text></dd>
            <dt>Geography / period</dt><dd><Text>{p.geography}</Text> · <Text>{p.period_text}</Text></dd>
            <dt>Scope</dt><dd><Text>{p.scope}</Text></dd>
            <dt>Design</dt><dd><Text>{p.design}</Text></dd>
            <dt>Success criteria</dt><dd><Text>{p.success_criteria}</Text></dd>
            <dt>Data completeness</dt><dd><Text>{p.data_completeness}</Text></dd>
            <dt>Results vs expected</dt><dd>{p.results_status === "not_reported" ? <span className="badge warn">results not reported</span> : p.results_status} <Text>{p.results}</Text></dd>
            <dt>Uncertainties</dt><dd><Text>{p.uncertainties}</Text></dd>
            <dt>Assurance / verification</dt><dd><Text>{p.assurance}</Text></dd>
            <dt>Authority involvement</dt><dd><Text>{p.authority_involvement}</Text></dd>
            <dt>Acceptance scope</dt><dd><Text>{p.acceptance_scope}</Text></dd>
            <dt>Replication limits</dt><dd><Text>{p.replication_limits}</Text></dd>
            <dt>Publication permission</dt><dd>{p.publication_permission.replace("_", " ")}</dd>
          </dl>
          <h2>Solutions</h2>
          {data.solutions.length ? <ul>{data.solutions.map((s) => <li key={s.link_id}><Link href={`/solutions/${s.code}`}>{s.code} {s.title}</Link></li>)}</ul> : <Empty>None.</Empty>}
          {canCreate(user) && <LinkForm kind="pilot_solution" a={p.id} options={data.solOpts} returnTo={here} label="Link a solution" />}
          <h2>Issues tested</h2>
          <ul className="small">{data.issues.map((i) => <li key={i.link_id}><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link> {canEdit && <Unlink kind="pilot_issue" id={i.link_id} returnTo={here} />}</li>)}</ul>
          {canCreate(user) && <LinkForm kind="pilot_issue" a={p.id} options={data.issueOpts} returnTo={here} label="Link an issue" />}
          <h2>Regulatory decisions</h2>
          {data.decisions.length ? <ul>{data.decisions.map((d) => <li key={d.id}>{d.code} {d.decision_kind.replaceAll("_", " ")} — {d.authority} {d.scope_conditions}</li>)}</ul> : <Empty>No decision recorded. A request for validation is not a decision.</Empty>}
          <h2>Challenges</h2>
          {data.challenges.length ? <ul>{data.challenges.map((c) => <li key={c.id}>{c.code} [{c.disposition}] {c.statement}</li>)}</ul> : <Empty>None.</Empty>}
          {canCreate(user) && (
            <details><summary>Challenge this pilot assessment</summary>
              <form action={createChallenge} className="card">
                <input type="hidden" name="_target_col" value="pilot_id" /><input type="hidden" name="_target_id" value={p.id} /><input type="hidden" name="_return" value={here} />
                <div className="field"><label htmlFor="st">Statement *</label><textarea id="st" name="statement" required /></div>
                <div className="field"><label htmlFor="cd">Conflict declaration</label><textarea id="cd" name="conflict_declaration" /></div>
                <div className="actions"><button type="submit">Submit challenge</button></div>
              </form>
            </details>
          )}
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
    </>
  );
}
