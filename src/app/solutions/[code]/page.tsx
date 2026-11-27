import Link from "next/link";
import { notFound } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { getSolution, options, recordMeta } from "@/lib/queries";
import { label, loadVocab } from "@/lib/vocab";
import { safeUrl } from "@/lib/markdown";
import { Empty, Flash, Readiness, Text, VBadge, VList, type SP } from "@/components/ui";
import { LinkForm, RecordPanel, Unlink } from "@/components/forms";

export default async function SolutionPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => {
    const s = await getSolution(db, code);
    if (!s) return null;
    const [meta, v, issues, sources, orgs] = await Promise.all([recordMeta(db, s.id), loadVocab(db), options(db, "issue"), options(db, "source"), options(db, "organisation")]);
    return { s, meta, v, issues, sources, orgs };
  });
  if (!data) notFound();
  const { s, v, meta } = data;
  const here = `/solutions/${s.code}`;
  const canEdit = Number(meta?.my_level) >= 2;
  const cov = (v.get("coverage") ?? []).map((t) => [t.code, t.label] as [string, string]);
  return (
    <>
      <p className="small"><Link href="/solutions">Solutions</Link></p>
      <h1><span className="code">{s.code}</span> {s.title} {s.is_research_lead && <span className="badge lead">research lead</span>}</h1>
      <p className="lede">{s.provider_text} · <VBadge v={v} vocab="solution_type" code={s.solution_type} /> · Listing is not endorsement.</p>
      <Flash sp={sp} />
      <div className="actions">
        {canEdit && <Link className="btn" href={`/edit/solution/${s.id}`}>Edit</Link>}
        <Link className="btn secondary" href={`/solutions/compare?c=${s.code}`}>Compare with…</Link>
        {canCreate(user) && <Link className="btn secondary" href={`/new/evidence`}>Add evidence</Link>}
      </div>
      <div className="row">
        <div className="grow">
          <dl className="kv">
            <dt>Mechanism</dt><dd><Text md>{s.description}</Text></dd>
            <dt>Applicability</dt><dd><Text>{s.applicability}</Text></dd>
            <dt>Products / geography</dt><dd><VList v={v} vocab="product" codes={s.products} /> · {s.geography ?? <span className="unknown">unknown</span>}</dd>
            <dt>Maturity</dt><dd><VBadge v={v} vocab="maturity" code={s.maturity} /> <span className="small muted">(requires scoped evidence; publication or marketing is not deployment)</span></dd>
            <dt>Evidence type</dt><dd><VList v={v} vocab="evidence_quality" codes={s.evidence_quality} /></dd>
            <dt>Regulatory status</dt><dd><VBadge v={v} vocab="regulatory_status" code={s.regulatory_status} /> · {s.decisions.length ? `${s.decisions.length} decision record(s)` : "No regulatory decision recorded"}</dd>
            <dt>Environmental effectiveness</dt><dd><VBadge v={v} vocab="environmental_effect" code={s.environmental_effect} /> <span className="small muted">Compliance, attribution or certificate retirement is not proof of physical abatement.</span><br /><Text>{s.environmental_notes}</Text></dd>
            <dt>Data / assurance requirements</dt><dd><Text>{s.data_assurance_requirements}</Text></dd>
            <dt>Cost / performance</dt><dd><Text>{s.cost_performance}</Text></dd>
            <dt>Limitations</dt><dd><Text>{s.limitations}</Text></dd>
            <dt>Evidence gap / next step</dt><dd><Text>{s.gap_next_step}</Text></dd>
          </dl>
        </div>
        <div style={{ width: 340 }}><RecordPanel meta={meta} v={v} returnTo={here} /></div>
      </div>
      <h2>Issues addressed (per-link coverage)</h2>
      {s.issues.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Issue</th><th>Issue readiness</th><th>Coverage</th><th>Mechanism</th><th>Assumptions / limitations</th><th></th></tr></thead>
          <tbody>{s.issues.map((i: Record<string, string>) => (
            <tr key={i.link_id}><td><Link href={`/issues/${i.code}`}>#{i.code} {i.title}</Link></td><td><Readiness v={v} code={i.readiness} /></td>
              <td><span className={`badge cov-${i.coverage}`}>{label(v, "coverage", i.coverage)}</span></td><td className="small">{i.mechanism}</td><td className="small">{i.assumptions} {i.limitations}</td>
              <td>{canEdit && <Unlink kind="solution_issue" id={i.link_id} returnTo={here} />}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No issue links.</Empty>}
      {canCreate(user) && <LinkForm kind="solution_issue" a={s.id} options={data.issues} returnTo={here} label="Link to an issue" extras={[{ name: "coverage", label: "Coverage", options: cov }, { name: "mechanism", label: "Specific mechanism" }, { name: "limitations", label: "Limitations" }]} />}
      {s.subIssues.length > 0 && <><h3>Sub-issue links</h3><ul>{s.subIssues.map((x: Record<string, string>) => <li key={x.link_id}>{x.code} {x.title} ({label(v, "coverage", x.coverage)})</li>)}</ul></>}

      <h2>Sources</h2>
      {s.sources.length ? <ul>{s.sources.map((x: Record<string, string>) => <li key={x.link_id}><Link href={`/evidence/sources/${x.code}`}>{x.code}</Link> {safeUrl(x.uri) ? <a href={safeUrl(x.uri)!} target="_blank" rel="noopener noreferrer nofollow">{x.title}</a> : x.title} <span className="small muted">{x.source_type}; {x.review_state}</span></li>)}</ul> : <Empty>No source linked.</Empty>}
      {canCreate(user) && <LinkForm kind="solution_source" a={s.id} options={data.sources} returnTo={here} label="Cite a source" extras={[{ name: "locator", label: "Locator" }]} />}

      <h2>Organisations</h2>
      {s.orgs.length ? <ul>{s.orgs.map((o: Record<string, string>) => <li key={o.link_id}><Link href={`/organisations/${o.code}`}>{o.name}</Link> <span className="small muted">({o.role}, {o.match_basis})</span></li>)}</ul> : <Empty>No directory entry linked (provider text kept as stated).</Empty>}
      {canCreate(user) && <LinkForm kind="solution_org" a={s.id} options={data.orgs} returnTo={here} label="Link an organisation" extras={[{ name: "role", label: "Role", options: [["provider", "Provider"], ["research_lead", "Research lead"], ["owner", "Owner"], ["contributor", "Contributor"]] }]} />}

      <h2>Pilots and cases</h2>
      {s.pilots.length ? <ul>{s.pilots.map((p: Record<string, string>) => <li key={p.link_id}><Link href={`/pilots/${p.code}`}>{p.code} {p.title}</Link> — results: {p.results_status.replaceAll("_", " ")}</li>)}</ul> : <Empty>No pilot linked.</Empty>}
      <h2>Evidence</h2>
      {s.evidence.length ? <ul>{s.evidence.map((e: Record<string, string>) => <li key={e.link_id}><Link href={`/evidence/items/${e.code}`}>{e.code}</Link> [{e.stance}] {e.claim}</li>)}</ul> : <Empty>No evidence items linked.</Empty>}
      <h2>Regulatory decisions</h2>
      {s.decisions.length ? <ul>{s.decisions.map((d: Record<string, string>) => <li key={d.id}>{d.code} {d.decision_kind} {d.authority}</li>)}</ul> : <Empty>No written regulatory decision recorded. Stakeholder expectations are not decisions.</Empty>}
    </>
  );
}
