import Link from "next/link";
import { fieldLabel, isChoice, showValue, targetHref, wordDiff, type Decision, type MonthChange, type TargetKind } from "@/lib/changeProposals";
import type { Term } from "@/lib/monthly";

export function ProposeLink({ kind, code, pending }: { kind: TargetKind; code: string; pending: number }) {
  return <>
    <Link className="btn" href={`/propose/${kind}/${code}`}>Propose a change</Link>
    {pending > 0 && <span className="badge warn" style={{ alignSelf: "center" }}>{pending} proposal{pending > 1 ? "s" : ""} awaiting a decision</span>}
  </>;
}

/** Value of a field: status badge, list label or text. */
export function FieldValue({ field, value, t }: { field: string; value: string | null; t: Term[] }) {
  if (!value) return <span className="unknown">{field === "readiness" ? "Not assessed" : "Empty"}</span>;
  if (field === "readiness") {
    const s = t.find((x) => x.code === value);
    return <span className="badge stage" style={{ background: s?.fill, color: s?.text }}>{s?.label ?? value}</span>;
  }
  return <span style={{ whiteSpace: "pre-wrap" }}>{showValue(field, value, t)}</span>;
}

/** New value of a text, with the words added and removed marked. */
export function Changed({ field, before, after, t }: { field: string; before: string | null; after: string; t: Term[] }) {
  const parts = !isChoice(field) && field !== "other" && before ? wordDiff(before, after) : null;
  if (!parts) return <FieldValue field={field} value={after} t={t} />;
  return <span style={{ whiteSpace: "pre-wrap" }}>{parts.map((p, k) => (p.t === "same" ? p.s : p.t === "add" ? <ins key={k}>{p.s}</ins> : <del key={k}>{p.s}</del>))}</span>;
}

const DECISION: Record<Decision["decision"], [string, string]> = {
  accepted: ["accepted", "internal"], amended: ["accepted with changes", "internal"], merged: ["settled with another proposal", "internal"],
  rejected: ["not retained", "restricted"], deferred: ["postponed to the next month", "warn"],
};
export const DecisionBadge = ({ d }: { d: Decision }) => <span className={`badge ${DECISION[d.decision][1]}`}>{DECISION[d.decision][0]}</span>;

/** "Changes validated this month" (monthly report): what changed and why; never who proposed it. */
export function MonthChanges({ rows, t }: { rows: MonthChange[]; t: { stages: Term[] } }) {
  if (!rows.length) return null;
  return (
    <div className="table-wrap"><table className="month-changes">
      <thead><tr><th>ID</th><th>What changed</th><th>Before</th><th>After</th><th>Reason</th></tr></thead>
      <tbody>{rows.map((r, k) => (
        <tr key={k}><td className="code"><Link href={targetHref(r.kind, r.code)}>{r.code}</Link></td>
          <td className="small"><strong>{fieldLabel(r.kind, r.field)}</strong><div className="muted">{r.title}</div>
            {r.minor && <span className="badge">minor correction</span>} {r.merged > 0 && <span className="badge">{r.merged + 1} proposals</span>} {!r.done && <span className="badge warn">to be carried out</span>}</td>
          <td className="small">{r.field === "other" ? "—" : <FieldValue field={r.field} value={r.before_value} t={t.stages} />}</td>
          <td className="small"><FieldValue field={r.field} value={r.final_value} t={t.stages} /></td>
          <td className="small">{r.reason}</td></tr>
      ))}</tbody>
    </table></div>
  );
}
