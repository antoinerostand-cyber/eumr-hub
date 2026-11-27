import Link from "next/link";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listRequirements, options } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { Empty, Flash, VBadge, VList, type SP } from "@/components/ui";
import { LinkForm, Unlink } from "@/components/forms";

export default async function Crosswalk({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { rows, v, issues } = await withUser(user.id, async (db) => ({ rows: await listRequirements(db), v: await loadVocab(db), issues: await options(db, "issue") }));
  const here = "/regulations/crosswalk";
  return (
    <>
      <p className="small"><Link href="/regulations">Regulatory benchmark</Link></p>
      <h1>EUMR legal crosswalk (completeness review)</h1>
      <p className="notice">The systematic legal cross-check is outstanding. Entries are added manually per provision and start as <strong>unreviewed</strong>; nothing is generated from issue titles. An unmapped obligation is a research gap, not proof of non-compliance. Coverage: unreviewed / mapped / gap identified / not applicable (rationale required).</p>
      <Flash sp={sp} />
      {canCreate(user) && <div className="actions"><Link className="btn" href="/new/requirement">Add requirement (provision)</Link></div>}
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>ID</th><th>Instrument / provision</th><th>Requirement</th><th>Products / actor</th><th>Status / dates</th><th>Legal review</th><th>Issue coverage</th></tr></thead>
          <tbody>{rows.map((q) => (
            <tr key={q.id} id={q.code}><td className="code">{q.code} <Link className="small" href={`/edit/requirement/${q.id}`}>edit</Link></td><td>{q.instrument} <strong>{q.provision}</strong></td><td className="small">{q.description}</td>
              <td className="small"><VList v={v} vocab="product" codes={q.products} /> · {q.affected_actor}</td>
              <td className="small"><VBadge v={v} vocab="instrument_status" code={q.instrument_status} /> {q.dates_note}</td>
              <td><span className={`badge ${q.legal_review_status === "unreviewed" ? "warn" : ""}`}>{q.legal_review_status}</span></td>
              <td className="small">
                {(q.links as { link_id: string; code: string; status: string; rationale: string }[]).map((l) => <div key={l.link_id}>#{l.code}: <span className="badge">{l.status.replaceAll("_", " ")}</span> {l.rationale} <Unlink kind="requirement_issue" id={l.link_id} returnTo={here} /></div>)}
                {canCreate(user) && <LinkForm kind="requirement_issue" a={q.id} options={issues} returnTo={here} label="Map to issue"
                  extras={[{ name: "coverage_status", label: "Coverage", options: [["unreviewed", "Unreviewed"], ["mapped", "Mapped"], ["gap_identified", "Gap identified"], ["not_applicable", "Not applicable"]] }, { name: "rationale", label: "Rationale" }]} />}
              </td></tr>
          ))}</tbody>
        </table></div>
      ) : <Empty>No provisions recorded yet. Add provisions of Regulation (EU) 2024/1787 one by one with exact article references.</Empty>}
    </>
  );
}
