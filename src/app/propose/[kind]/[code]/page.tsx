import Link from "next/link";
import { notFound } from "next/navigation";
import { canPropose, requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { choicesFor, currentValue, fieldLabel, isChoice, nextMeeting, PROPOSAL_FIELDS, targetHref, type TargetKind } from "@/lib/changeProposals";
import { stageTerms } from "@/lib/monthly";
import { FieldValue } from "@/components/proposals";
import { SubmitForm } from "@/components/proposalForms";
import type { SP } from "@/components/ui";

export default async function ProposePage({ params, searchParams }: { params: Promise<{ kind: string; code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { kind: k, code } = await params;
  const sp = await searchParams;
  if (k !== "question" && k !== "issue") notFound();
  const kind: TargetKind = k;
  const fields = PROPOSAL_FIELDS[kind];
  const field = fields.find(([f]) => f === sp.field)?.[0] ?? null;
  const data = await withUser(user.id, async (db) => {
    const target = (await db.query<{ id: string; title: string; workspace: string }>(kind === "question"
      ? "select id, title, workspace from app.sub_issues where code = $1 and taxonomy_version = app.active_taxonomy() and active"
      : "select id, title, workspace from app.issues where code = $1 and active", [code])).rows[0];
    if (!target) return null;
    await switchWorkspace(db, target.workspace);
    const values: Record<string, string | null> = {};
    for (const [f] of fields) if (f !== "other" && (!field || f === field)) values[f] = await currentValue(db, kind, target.id, f);
    return { target, values, meeting: await nextMeeting(db), t: (await stageTerms(db)).stages };
  });
  if (!data) notFound();
  const { target, values, meeting, t } = data;
  const here = `/propose/${kind}/${code}`;
  return (
    <>
      <p className="small"><Link href={targetHref(kind, code)}>← back to {code}</Link></p>
      <h1>Propose a change — <span className="code">{code}</span> {target.title}</h1>
      <p className="lede">Your proposal changes nothing by itself: the committee decides on it before the monthly report{meeting ? <> (next meeting {meeting.meeting}; proposals received by {meeting.deadline ?? meeting.meeting})</> : ""}. <Link href="/help">How it works</Link></p>
      {!canPropose(user) ? <p className="flash err">Your account can read but not propose. Ask an administrator for the right to propose changes.</p>
        : field ? (
          <>
            <h2>{fieldLabel(kind, field)}</h2>
            {field !== "other" && <div className="card" style={{ background: "var(--bg-2)", marginBottom: 10 }}><p className="small muted" style={{ margin: "0 0 4px" }}>Current value</p><FieldValue field={field} value={values[field]} t={t} /></div>}
            <SubmitForm key={field} kind={kind} target={target.id} field={field} initial={isChoice(field) ? "" : values[field] ?? ""} choices={choicesFor(field, t)} />
            <p className="small"><Link href={here}>Choose another item</Link></p>
          </>
        ) : (
          <>
            <h2>What would you like to change?</h2>
            <div className="table-wrap"><table>
              <thead><tr><th>Item</th><th>Current value</th><th></th></tr></thead>
              <tbody>{fields.map(([f, l]) => (
                <tr key={f}><td><strong>{l}</strong></td><td className="small">{f === "other" ? <span className="muted">Anything that is not in this list</span> : <FieldValue field={f} value={values[f]} t={t} />}</td>
                  <td><Link className="btn secondary" href={`${here}?field=${f}`} aria-label={`Propose: ${l}`}>Propose</Link></td></tr>
              ))}</tbody>
            </table></div>
          </>
        )}
    </>
  );
}
