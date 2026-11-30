/* Print-ready report rendering shared by live reports and saved snapshots. */
import type { Report } from "@/lib/reports";
import { label, labels, type VocabMap } from "@/lib/vocab";
import { GapsChart, ImplementationMap, StageByCommunity } from "./monthCharts";
import { monthStory, type MonthRow, type MonthView, type Term } from "@/lib/monthly";

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const U = (s: unknown) => (s == null || s === "" ? <span className="unknown">Unknown / not recorded</span> : <span style={{ whiteSpace: "pre-wrap" }}>{String(s)}</span>);

export function ReportView({ report, v, audience, narrative, snapshot }: { report: Report; v: VocabMap; audience: string; narrative?: string; snapshot?: string }) {
  const d = report.data as R;
  return (
    <article className="report">
      <div className="masthead">
        <div className="rp">ROSTAND PARTNERS</div>
        <div className="tag">Strategic Advisory · AI • Space • Energy • Climate • Geopolitics</div>
      </div>
      <h1>{report.title}</h1>
      <p className="small">Generated {report.generatedAt.slice(0, 16).replace("T", " ")} UTC · data as of {report.asOf.slice(0, 10)}{snapshot && ` · snapshot ${snapshot}`}</p>
      <div className="confidential">CONFIDENTIAL – {audience}. Contains only records authorised for the generating user. Do not forward beyond the named audience.</div>
      <p className="small muted">{report.scopeNote}</p>
      {narrative && <section><h2>Editor’s note</h2><p style={{ whiteSpace: "pre-wrap" }}>{narrative}</p></section>}
      {report.template === "issue" && <IssueBrief d={d} v={v} />}
      {report.template === "executive" && <Executive d={d} v={v} />}
      {report.template === "organisation" && <OrgBrief d={d} v={v} />}
      <h2>Legend</h2>
      <dl className="kv small">{(v.get("readiness") ?? []).map((t) => [<dt key={t.code + "t"}>{t.label}</dt>, <dd key={t.code + "d"}>{t.definition}</dd>])}</dl>
    </article>
  );
}

function IssueBrief({ d, v }: { d: R; v: VocabMap }) {
  const i = d.issue;
  return (
    <>
      <h2>Problem and scope</h2>
      <p><strong>#{i.code} {i.title}</strong> — lead community: {i.community}. {U(i.definition)}</p>
      <p><strong>Scope:</strong> {U(i.assessment_scope)}</p>
      <p><strong>Legal basis / crosswalk:</strong> {d.requirements.length ? d.requirements.map((q: R) => `${q.instrument} ${q.provision} (${q.coverage_status})`).join("; ") : "No provision mapped; legal crosswalk outstanding."}</p>
      <h2>Current readiness and rationale</h2>
      <p><strong>{label(v, "readiness", i.readiness)}</strong> ({i.readiness_approval}) · evidence state: {U(i.evidence_state)} · impact {i.impact ?? "n/a"} · effort {i.effort ?? "n/a"}</p>
      <p>{U(i.evidence_narrative)}</p>
      <h2>What remains unproven</h2><p>{U(i.unproven)}</p>
      {d.activeQs?.length > 0 && <>
        <h2>Active questions — implementation {d.period}</h2>
        <table><thead><tr><th>ID</th><th>Question</th><th>Stage · setting</th><th>Full-test verdict</th><th>Next milestone</th></tr></thead>
          <tbody>{(d.activeQs as MonthRow[]).map((q) => <tr key={q.code}><td className="code">{q.code}</td><td>{q.title}<div className="small muted">{q.criterion}</div></td>
            <td>{(d.terms.stages as Term[]).find((x) => x.code === q.stage)?.label}{q.obs?.setting ? ` · ${q.obs.setting}` : ""}</td>
            <td>{(d.terms.verdicts as Term[]).find((x) => x.code === q.verdict)?.label}{q.openCondition ? " — OPEN CONDITION" : ""}</td><td className="small">{q.obs?.next_milestone}</td></tr>)}</tbody></table>
      </>}
      <h2>Historical sub-issues (27 Nov baseline, taxonomy v02)</h2>
      <table><thead><tr><th>ID</th><th>Question</th><th>Validation test</th><th>Readiness</th><th>Maturity / evidence / regulatory</th></tr></thead>
        <tbody>{d.subIssues.map((s: R) => <tr key={s.code}><td className="code">{s.code}</td><td>{s.title}</td><td className="small">{s.success_criterion}</td><td>{label(v, "readiness", s.readiness)}</td>
          <td className="small">{label(v, "maturity", s.maturity)}; {labels(v, "evidence_quality", s.evidence_quality)}; {label(v, "regulatory_status", s.regulatory_status)}</td></tr>)}</tbody></table>
      <h2>Approaches and evidence</h2>
      {d.solutions.length ? <table><thead><tr><th>ID</th><th>Approach</th><th>Coverage</th><th>Maturity</th><th>Regulatory</th><th>Gap</th></tr></thead>
        <tbody>{d.solutions.map((s: R) => <tr key={s.code}><td className="code">{s.code}</td><td>{s.title}{s.is_research_lead ? " (research lead)" : ""}</td><td>{label(v, "coverage", s.coverage)}</td><td>{label(v, "maturity", s.maturity)}</td><td>{label(v, "regulatory_status", s.regulatory_status)}</td><td className="small">{s.gap_next_step}</td></tr>)}</tbody></table>
        : <p className="unknown">No accessible approach linked.</p>}
      {d.pilots.length > 0 && <p><strong>Pilots:</strong> {d.pilots.map((p: R) => `${p.code} ${p.title} – results ${p.results_status.replaceAll("_", " ")}, ${label(v, "regulatory_status", p.regulatory_status)}`).join("; ")}</p>}
      {d.evidence.length > 0 && <ul>{d.evidence.map((e: R) => <li key={e.code}>{e.code} [{e.stance}] {e.claim}</li>)}</ul>}
      <h2>Validation tests and next actions</h2>
      <p>{U(i.next_test)}</p>
      {d.actions.length > 0 && <ul>{d.actions.map((a: R) => <li key={a.code}>{a.code} [{a.status}] {a.question}</li>)}</ul>}
      <h2>Five stakeholder roles (suggested, not confirmed)</h2>
      <table><thead><tr><th>Role</th><th>Candidates</th><th>Contribution / question</th></tr></thead>
        <tbody>{d.roles.map((r: R) => <tr key={r.id}><td>{label(v, "stakeholder_role", r.role)}</td><td>{r.candidate_text}</td><td className="small">{r.contribution}</td></tr>)}</tbody></table>
      <h2>Sources</h2>
      <ol className="small">{d.sources.map((s: R) => <li key={s.code}>[{s.code}] {s.title}. {s.edition_text}. {s.is_public_source ? s.uri : "Non-public reference – not distributed"}{s.locator ? ` – ${s.locator}` : ""}. Limits: {s.limitations}</li>)}</ol>
    </>
  );
}

function Executive({ d, v }: { d: R; v: VocabMap }) {
  const states = (v.get("readiness") ?? []).filter((t) => t.code !== "not_assessed");
  const comms = [...new Set((d.issues as R[]).map((i) => i.community))];
  return (
    <>
      <h2>Mission</h2>
      <p>Connect existing research, regulation, industrial experience and pilots to support effective EUMR implementation and real methane reductions; identify genuine gaps rather than prove a predetermined conclusion.</p>
      <h2>Readiness overview ({d.issues.length} issues)</h2>
      <table><thead><tr><th>Community</th>{states.map((s) => <th key={s.code} className="num">{s.label}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{comms.map((c) => {
          const its = (d.issues as R[]).filter((i) => i.community === c);
          return <tr key={c}><th>{c}</th>{states.map((s) => <td key={s.code} className="num">{its.filter((i) => i.readiness === s.code).length}</td>)}<td className="num">{its.length}</td></tr>;
        })}</tbody></table>
      <p className="small muted">Counts of distinct issue IDs. No compliance percentage is computed.</p>
      {d.month && (() => {
        const mv = d.month as MonthView; const tt = d.terms as { stages: Term[]; verdicts: Term[] };
        const st = monthStory(mv, (c) => tt.stages.find((x) => x.code === c)?.label ?? c);
        return <>
          <h2>Implementation by sub-issue — {mv.period}</h2>
          <p className="story">{st.map}</p>
          <ImplementationMap v={mv} t={tt} link={false} />
          <h3>By lead community</h3>
          <StageByCommunity v={mv} t={tt} />
          <h3>Route unresolved versus open condition</h3>
          <p className="story">{st.gaps}</p>
          <GapsChart v={mv} t={tt} />
          <p className="small">{st.fieldwork}</p>
        </>;
      })()}
      <h2>Issues</h2>
      <table><thead><tr><th>ID</th><th>Issue</th><th>Readiness</th><th className="num">Impact</th><th className="num">Effort</th><th>Critical gap</th></tr></thead>
        <tbody>{(d.issues as R[]).map((i) => <tr key={i.code}><td className="code">{i.code}</td><td>{i.title}</td><td>{label(v, "readiness", i.readiness)}</td><td className="num">{i.impact ?? "n/a"}</td><td className="num">{i.effort ?? "n/a"}</td><td className="small">{i.unproven}</td></tr>)}</tbody></table>
      <h2>Evidence and pilot progress</h2>
      <ul>{(d.pilots as R[]).map((p) => <li key={p.code}>{p.code} {p.title}: {label(v, "maturity", p.maturity)}, {labels(v, "evidence_quality", p.evidence_quality)}, {label(v, "regulatory_status", p.regulatory_status)}; written decisions: {p.decision_count}; results {p.results_status.replaceAll("_", " ")}.</li>)}</ul>
      <p>Sources recorded: {d.dash.totals.sources}; evidence items: {d.dash.totals.evidence}; documented regulatory decisions: {d.dash.totals.decisions}.</p>
      <h2>Decisions needed and actions</h2>
      {(d.actions as R[]).length ? <ul>{(d.actions as R[]).map((a) => <li key={a.code}>{a.code} {a.issue_code ? `#${a.issue_code}` : ""} {a.question} ({a.priority})</li>)}</ul> : <p className="unknown">No open actions recorded.</p>}
      <p className="small">Open institutional decisions (sponsor, governance, publication authority, hosting) are tracked in docs/decisions.md.</p>
    </>
  );
}

function OrgBrief({ d, v }: { d: R; v: VocabMap }) {
  const o = d.org;
  return (
    <>
      <h2>Organisation</h2>
      <p><strong>{o.name}</strong> ({o.category}; {o.entity_kind}). Engagement status: {o.engagement_status}. Listing does not imply participation.</p>
      <h2>Relevant issues</h2>
      <table><thead><tr><th>ID</th><th>Issue</th><th>Readiness</th><th>Engagement question (what remains unproven)</th></tr></thead>
        <tbody>{(d.issues as R[]).map((i) => <tr key={i.code}><td className="code">{i.code}</td><td>{i.title}</td><td>{label(v, "readiness", i.readiness)}</td><td className="small">{i.unproven}</td></tr>)}</tbody></table>
      <h2>Roles suggested for this organisation</h2>
      {(d.roles as R[]).length ? <ul>{(d.roles as R[]).map((r) => <li key={r.id}>#{r.issue_code} {label(v, "stakeholder_role", r.role)} — {r.contribution}</li>)}</ul> : <p className="unknown">No exact role mapping.</p>}
      <h2>Related solutions</h2>
      {(d.solutions as R[]).length ? <ul>{(d.solutions as R[]).map((s) => <li key={s.code}>{s.code} {s.title} — {label(v, "maturity", s.maturity)}; {s.gap_next_step}</li>)}</ul> : <p className="unknown">None linked.</p>}
      <h2>Public evidence</h2>
      <ol className="small">{(d.sources as R[]).map((s) => <li key={s.code}>[{s.code}] {s.title}. {s.edition_text}. {s.uri}</li>)}</ol>
      <h2>Open actions on these issues</h2>
      {(d.actions as R[]).length ? <ul>{(d.actions as R[]).map((a) => <li key={a.code}>{a.code} #{a.issue_code} {a.question}</li>)}</ul> : <p className="unknown">None.</p>}
    </>
  );
}
