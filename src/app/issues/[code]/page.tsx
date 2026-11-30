import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { canCreate, requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { getIssue, issueDetail, options, recordMeta } from "@/lib/queries";
import { label, loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { Empty, Flash, fmtDate, Readiness, Text, VBadge, VList, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";
import { addLink, createChallenge } from "@/server/actions";
import { monthView, resolveMonth, stageTerms } from "@/lib/monthly";

export default async function IssuePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const issue = await getIssue(db, code);
    if (!issue) return null;
    await switchWorkspace(db, issue.workspace); // a coal issue opened by URL is shown with coal months and options
    const [detail, meta, v, opt] = await Promise.all([
      issueDetail(db, issue.id), recordMeta(db, issue.id), loadVocab(db),
      Promise.all(["source", "solution", "issue", "community", "precedent", "pilot"].map((k) => options(db, k))),
    ]);
    const m = await resolveMonth(db, typeof sp.month === "string" ? sp.month : undefined, user.roles);
    const mv = m.period ? await monthView(db, m.period) : null;
    return { issue, detail, meta, v, mv, terms: await stageTerms(db), opt: { source: opt[0], solution: opt[1], issue: opt[2], community: opt[3], precedent: opt[4], pilot: opt[5] } };
  });
  if (!data) notFound(); // identical response for "missing" and "not authorised"
  const { issue: i, detail: d, meta, v, opt, mv, terms } = data;
  const activeQs = mv ? mv.rows.filter((r) => r.parent === i.code) : [];
  const stLabel = (c: string) => terms.stages.find((x) => x.code === c);
  const vLabel = (c: string) => terms.verdicts.find((x) => x.code === c)?.label ?? c;
  const here = `/issues/${i.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  const roleOrder = (v.get("stakeholder_role") ?? []).map((t) => t.code);
  return (
    <>
      <p className="small"><Link href="/issues">Issues</Link> / {i.community}</p>
      <h1><span className="code">#{i.code}</span> {i.title}</h1>
      {!i.active && <p className="retired-banner"><strong>No longer an active {i.workspace === "coal" ? "coal" : "oil & gas"} issue.</strong> {i.retired_note} Its reviews and links are kept below as history and are not counted in charts.</p>}
      <p className="lede">27 Nov baseline readiness: <Readiness v={v} code={i.readiness} approval={i.readiness_approval} /> · Lead community: <Link href={`/communities/${i.community_code}`}>{i.community}</Link>
        {d.contributing.length > 0 && <> · Contributing: {d.contributing.map((c) => c.name).join(", ")}</>}
        {" "}· Impact {i.impact ?? "n/a"} · Effort {i.effort ?? "n/a"}</p>
      <Flash sp={sp} />
      <div className="actions no-print">
        {canEdit && <Link className="btn" href={`/edit/issue/${i.id}`}>Edit issue</Link>}
        {canCreate(user) && <Link className="btn secondary" href={`/new/evidence?issue=${i.code}`}>Contribute evidence</Link>}
        {canCreate(user) && <Link className="btn secondary" href={`/new/solution?issue=${i.code}`}>Propose solution</Link>}
        {canCreate(user) && <Link className="btn secondary" href={`/new/action?issue=${i.code}`}>Add investigation action</Link>}
        {user.roles.includes("coordinator") && <Link className="btn secondary" href={`/new/question?issue=${i.code}`}>Propose new question</Link>}
        <Link className="btn secondary" href={`/reports/issue/${i.code}`}>Generate issue brief</Link>
        <a className="btn secondary" href="#challenge">Challenge assessment</a>
      </div>

      <div className="row">
        <div className="grow">
          <h2>Definition and scope</h2>
          <dl className="kv">
            <dt>Definition</dt><dd><Text>{i.definition}</Text></dd>
            <dt>Why it matters</dt><dd><Text md>{i.why_it_matters}</Text></dd>
            <dt>Assessment scope</dt><dd><Text>{i.assessment_scope}</Text></dd>
            <dt>Products</dt><dd><VList v={v} vocab="product" codes={i.products} /></dd>
            <dt>Jurisdictions</dt><dd>{i.jurisdictions?.length ? i.jurisdictions.join(", ") : <span className="unknown">Not specified</span>}</dd>
            <dt>Assessment status</dt><dd>{label(v, "assessment_status", i.assessment_status)}</dd>
          </dl>

          <h2>Current assessment</h2>
          <dl className="kv">
            <dt>Editorial readiness</dt><dd><Readiness v={v} code={i.readiness} approval={i.readiness_approval} /> <span className="small muted">(reviewed judgement for the stated scope; not an average of sub-issues)</span></dd>
            <dt>Evidence state</dt><dd>{i.evidence_state ?? <span className="unknown">not recorded</span>}</dd>
            <dt>Evidence and candidate approaches</dt><dd><Text md>{i.evidence_narrative}</Text></dd>
            <dt>What remains unproven</dt><dd><Text md>{i.unproven}</Text></dd>
            <dt>Next evidence / validation test</dt><dd><Text md>{i.next_test}</Text></dd>
            <dt>Investigation priority</dt><dd><Text>{i.investigation_priority}</Text></dd>
          </dl>
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>

      <h2>Active questions — implementation {mv?.period ?? ""} ({activeQs.length})</h2>
      {activeQs.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Question and success criterion</th><th>Stage · setting</th><th>Full-test verdict</th><th>Next milestone</th><th>vs {mv?.prevPeriod}</th></tr></thead>
          <tbody>{activeQs.map((q) => { const s2 = stLabel(q.stage); return (
            <tr key={q.code}><td className="code"><Link href={`/questions/${q.code}?month=${mv!.period}`}>{q.code}</Link></td>
              <td>{q.title}<div className="small muted">{q.criterion}</div></td>
              <td><span className="badge stage" style={{ background: s2?.fill, color: s2?.text }}>{q.stage} · {s2?.label}</span>{q.obs?.setting && <div className="small">{q.obs.setting}</div>}</td>
              <td>{vLabel(q.verdict)}{q.openCondition && <> <span className="flag-open">OPEN CONDITION</span></>}</td>
              <td className="small">{q.obs?.next_milestone}</td><td className="small">{q.comparison}</td></tr>); })}</tbody>
        </table></div>
      ) : <Empty>No active question visible.</Empty>}

      <details>
        <summary>Historical questions — 27 Nov baseline, taxonomy v02 ({d.subIssues.length})</summary>
        <div className="table-wrap"><table>
          <thead><tr><th>Legacy ID</th><th>Question</th><th>Now part of</th><th>27 Nov readiness</th><th>Maturity</th><th>Evidence</th><th>Basis / limits</th></tr></thead>
          <tbody>{d.subIssues.map((s) => (
            <tr key={s.id}><td className="code"><Link href={`/sub-issues/${s.code}`}>{s.code}</Link></td><td>{s.title}</td>
              <td>{(s.successors as { code: string }[] | null)?.map((x) => <Link key={x.code} href={`/questions/${x.code}`}>{x.code}</Link>) ?? <span className="unknown">not mapped</span>}</td>
              <td><Readiness v={v} code={s.readiness} /></td><td><VBadge v={v} vocab="maturity" code={s.maturity} /></td><td className="small"><VList v={v} vocab="evidence_quality" codes={s.evidence_quality} /></td>
              <td className="small">{s.assessment_basis}</td></tr>
          ))}</tbody>
        </table></div>
      </details>

      <h2>Candidate solutions and research leads ({d.solutions.length})</h2>
      <p className="small muted">Coverage is recorded per link; a tag does not imply full coverage. Imported tags remain “Not assessed” until reviewed. No vendor recommendation or endorsement is implied.</p>
      {d.solutions.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Solution / lead</th><th>Coverage</th><th>Maturity</th><th>Evidence</th><th>Regulatory</th><th>Gap / next step</th><th></th></tr></thead>
          <tbody>{d.solutions.map((s) => (
            <tr key={s.link_id}><td className="code"><Link href={`/solutions/${s.code}`}>{s.code}</Link></td>
              <td>{s.title} {s.is_research_lead && <span className="badge lead">research lead</span>}<br /><span className="small muted">{s.provider_text}</span></td>
              <td><span className={`badge cov-${s.coverage}`}>{label(v, "coverage", s.coverage)}</span>{s.mechanism && <div className="small">{s.mechanism}</div>}</td>
              <td><VBadge v={v} vocab="maturity" code={s.maturity} /></td><td className="small"><VList v={v} vocab="evidence_quality" codes={s.evidence_quality} /></td>
              <td><VBadge v={v} vocab="regulatory_status" code={s.regulatory_status} /></td><td className="small">{s.gap_next_step}</td>
              <td>{canEdit && <Unlink kind="solution_issue" id={s.link_id} returnTo={here} />}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No accessible solution linked.</Empty>}
      {canCreate(user) && (
        <details className="no-print"><summary>Link an existing solution to #{i.code}</summary>
          <SolutionLinkForm issueId={i.id} solutions={opt.solution} here={here} v={v} />
        </details>
      )}

      <h2>Pilots ({d.pilots.length})</h2>
      {d.pilots.length ? <ul>{d.pilots.map((p) => (
        <li key={p.link_id}><Link href={`/pilots/${p.code}`}>{p.code} {p.title}</Link> — <VBadge v={v} vocab="maturity" code={p.maturity} /> <VBadge v={v} vocab="regulatory_status" code={p.regulatory_status} />{" "}
          <span className="small muted">results: {String(p.results_status).replaceAll("_", " ")}; environmental effect: {label(v, "environmental_effect", p.environmental_effect)}</span></li>
      ))}</ul> : <Empty>No accessible pilot linked.</Empty>}

      <h2>Evidence items ({d.evidence.length})</h2>
      <p className="small muted">Supporting and contradicting evidence are shown separately. Stakeholder-reported inputs are not public evidence.</p>
      {d.evidence.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Stance</th><th>Claim</th><th>Type</th><th>Limitations</th><th></th></tr></thead>
          <tbody>{d.evidence.map((e) => (
            <tr key={e.link_id}><td className="code"><Link href={`/evidence/items/${e.code}`}>{e.code}</Link></td><td><span className="badge">{e.stance}</span></td>
              <td>{e.claim}</td><td className="small"><VList v={v} vocab="evidence_quality" codes={e.evidence_quality} /></td><td className="small">{e.limitations}</td>
              <td>{canEdit && <Unlink kind="evidence_issue" id={e.link_id} returnTo={here} />}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No evidence items linked yet (sources below provide context only).</Empty>}

      <h2>Sources ({d.sources.length})</h2>
      {d.sources.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Title</th><th>Type</th><th>Date / edition</th><th>Locator</th><th>Review</th><th></th></tr></thead>
          <tbody>{d.sources.map((s) => (
            <tr key={s.link_id}><td className="code"><Link href={`/evidence/sources/${s.code}`}>{s.code}</Link></td>
              <td>{safeUrl(s.uri) ? <a href={safeUrl(s.uri)!} rel="noopener noreferrer nofollow" target="_blank">{s.title}</a> : s.title}{!s.is_public_source && <> <span className="badge warn">not public</span></>}</td>
              <td className="small">{s.source_type}</td><td className="small">{s.edition_text}</td><td className="small">{s.locator ?? <span className="unknown">no locator</span>}</td>
              <td className="small"><VBadge v={v} vocab="source_review" code={s.review_state} /></td><td>{canEdit && <Unlink kind="issue_source" id={s.link_id} returnTo={here} />}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No accessible sources.</Empty>}
      {canCreate(user) && <LinkForm kind="issue_source" a={i.id} options={opt.source} returnTo={here} label={`Cite a source for #${i.code}`} extras={[{ name: "locator", label: "Exact locator (article/section/page)" }, { name: "context", label: "Context" }]} />}

      <h2>Regulatory precedents and crosswalk</h2>
      {d.precedents.length ? <ul>{d.precedents.map((p) => (
        <li key={p.link_id}><Link href={`/regulations/${p.code}`}>{p.code} {p.jurisdiction}</Link> {p.record_kind === "research_lead" ? <span className="badge lead">research lead – unverified</span> : <VBadge v={v} vocab="instrument_status" code={p.instrument_status} />}
          {p.rationale && <span className="small muted"> — {p.rationale}</span>}</li>
      ))}</ul> : <Empty>No accessible precedent linked.</Empty>}
      <h3>Legal crosswalk</h3>
      {d.requirements.length ? <ul>{d.requirements.map((q) => <li key={q.link_id}>{q.instrument} {q.provision}: <span className="badge">{q.coverage_status.replaceAll("_", " ")}</span> <span className="small muted">legal review: {q.legal_review_status}</span></li>)}</ul>
        : <Empty>No provision mapped. The systematic legal cross-check is outstanding; an unmapped obligation is a research gap, not proof of non-compliance. <Link href="/regulations/crosswalk">Crosswalk</Link></Empty>}

      <h2>Stakeholder roles (five perspectives)</h2>
      <p className="small muted">Suggested targets from the workbook; not confirmed mandates, participation or endorsement. Organisations are linked only on exact name match or curator decision.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Role</th><th>Candidate organisations / groups (original text)</th><th>Linked directory entries</th><th>Engagement</th><th>Contribution / question</th></tr></thead>
        <tbody>{[...d.roles].sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)).map((r) => (
          <tr key={r.id}><td>{label(v, "stakeholder_role", r.role)}</td><td>{r.candidate_text}</td>
            <td className="small">{(r.orgs as { code: string; name: string }[]).map((o, k) => <Fragment key={o.code}>{k > 0 && ", "}<Link href={`/organisations/${o.code}`}>{o.name}</Link></Fragment>)}</td>
            <td className="small">{r.engagement_status}</td><td className="small">{r.contribution}</td></tr>
        ))}</tbody>
      </table></div>

      <h2>Related issues</h2>
      {d.links.length ? <ul>{d.links.map((l) => <li key={l.link_id}><span className="badge">{l.relationship}</span> <Link href={`/issues/${l.other_code}`}>#{l.other_code} {l.other_title}</Link> <span className="small muted">{l.rationale}</span> {canEdit && <Unlink kind="issue_link" id={l.link_id} returnTo={here} />}</li>)}</ul> : <Empty>No related issues recorded.</Empty>}
      {canCreate(user) && <LinkForm kind="issue_link" a={i.id} options={opt.issue.filter((o) => o.id !== i.id)} returnTo={here} label="Add related issue / dependency"
        extras={[{ name: "relationship", label: "Relationship", options: [["interface", "Interface"], ["dependency", "Dependency"], ["overlap", "Overlap"]] }, { name: "rationale", label: "Rationale" }]} />}
      {canCreate(user) && <LinkForm kind="issue_community" a={i.id} options={opt.community} returnTo={here} label="Add contributing community" />}

      <h2>Investigation actions ({d.actions.length})</h2>
      {d.actions.length ? <ul>{d.actions.map((a) => <li key={a.id}><span className="code">{a.code}</span> [{a.status}, {a.priority}] {a.question} {a.proposed_test && <span className="small muted">— test: {a.proposed_test}</span>} <Link className="small" href={`/edit/action/${a.id}`}>edit</Link></li>)}</ul> : <Empty>No actions recorded.</Empty>}

      <h2>Assessment history</h2>
      {d.assessments.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Dimension</th><th>Value</th><th>Previous</th><th>Rationale</th><th>Assessor</th><th>Approval</th></tr></thead>
          <tbody>{d.assessments.map((a) => <tr key={a.id}><td>{fmtDate(a.effective_date)}</td><td>{a.dimension}</td><td>{label(v, "readiness", a.value)}</td><td>{a.previous_value ? label(v, "readiness", a.previous_value) : "—"}</td><td className="small">{a.rationale}</td><td className="small">{a.assessor ?? "workbook import"}</td><td>{a.approval_state}</td></tr>)}</tbody>
        </table></div>
      ) : <Empty>No assessment history.</Empty>}

      <h2 id="challenge">Challenges and review</h2>
      {d.challenges.length ? <ul>{d.challenges.map((c) => <li key={c.id}><span className="code">{c.code}</span> <span className="badge">{c.disposition.replaceAll("_", " ")}</span> {c.statement} {c.response && <span className="small muted">— response: {c.response}</span>} <Link className="small" href={`/edit/challenge/${c.id}`}>respond</Link></li>)}</ul> : <Empty>No challenges recorded.</Empty>}
      {canCreate(user) && (
        <details className="no-print"><summary>Record a challenge to this assessment (does not change the assessment)</summary>
          <form action={createChallenge} className="card">
            <input type="hidden" name="_target_col" value="issue_id" /><input type="hidden" name="_target_id" value={i.id} /><input type="hidden" name="_return" value={here} />
            <div className="form-grid">
              <div className="field"><label htmlFor="cf">Challenged field</label><input id="cf" name="target_field" placeholder="e.g. readiness" /></div>
              <div className="field wide"><label htmlFor="cs">Statement *</label><textarea id="cs" name="statement" required /></div>
              <div className="field wide"><label htmlFor="ce">Evidence / source IDs</label><textarea id="ce" name="evidence" /></div>
              <div className="field wide"><label htmlFor="cp">Proposed correction</label><textarea id="cp" name="proposed_correction" /></div>
              <div className="field wide"><label htmlFor="cc">Conflict of interest declaration</label><textarea id="cc" name="conflict_declaration" /></div>
              <fieldset className="field wide"><legend>Access</legend>
                <label><input type="radio" name="_sharing" value="team" defaultChecked /> Internal – research team</label>{" "}
                <label><input type="radio" name="_sharing" value="restricted" /> Restricted – only me</label></fieldset>
            </div>
            <div className="actions"><button type="submit">Submit challenge</button></div>
          </form>
        </details>
      )}
    </>
  );
}

function SolutionLinkForm({ issueId, solutions, here, v }: { issueId: string; solutions: { id: string; label: string }[]; here: string; v: Awaited<ReturnType<typeof loadVocab>> }) {
  const coverage = (v.get("coverage") ?? []).map((t) => [t.code, t.label] as [string, string]);
  return (
    <form action={addLink} className="filters" style={{ marginTop: 6 }}>
      <input type="hidden" name="_kind" value="solution_issue" />
      <input type="hidden" name="b" value={issueId} />
      <input type="hidden" name="_return" value={here} />
      <label>Solution<select name="a" required defaultValue=""><option value="" disabled>Select…</option>{solutions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label>Coverage<select name="coverage">{coverage.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label>
      <label>Specific mechanism<input name="mechanism" /></label>
      <label>Limitations<input name="limitations" /></label>
      <button type="submit">Link solution</button>
    </form>
  );
}
