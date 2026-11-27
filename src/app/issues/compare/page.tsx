import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listIssues } from "@/lib/queries";
import { label, loadVocab } from "@/lib/vocab";
import type { SP } from "@/components/ui";

export default async function CompareIssues({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const codes = ([] as string[]).concat(sp.c ?? []).filter((c) => /^\d{2,}$/.test(c)).slice(0, 6);
  const { rows, v } = await withUser(user.id, async (db) => ({ rows: codes.length ? await listIssues(db, { codes: codes.join(",") }) : [], v: await loadVocab(db) }));
  const F: [string, string, (i: Record<string, unknown>) => unknown][] = [
    ["community", "Lead community", (i) => i.community], ["readiness", "Readiness", (i) => `${label(v, "readiness", i.readiness as string)} (${i.readiness_approval})`],
    ["impact", "Impact / effort", (i) => `${i.impact ?? "n/a"} / ${i.effort ?? "n/a"}`], ["def", "Definition", (i) => i.definition], ["scope", "Assessment scope", (i) => i.assessment_scope],
    ["es", "Evidence state", (i) => i.evidence_state], ["un", "What remains unproven", (i) => i.unproven], ["nt", "Next test", (i) => i.next_test],
    ["counts", "Sub-issues / solutions / sources / evidence", (i) => `${i.sub_count} / ${i.solution_count} / ${i.source_count} / ${i.evidence_count}`],
  ];
  return (
    <>
      <p className="small"><Link href="/issues">Issues</Link></p>
      <h1>Compare issues</h1>
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Dimension</th>{rows.map((i) => <th key={i.code}><Link href={`/issues/${i.code}`}>#{i.code}</Link> {i.title}</th>)}</tr></thead>
          <tbody>{F.map(([k, l, fn]) => <tr key={k}><th>{l}</th>{rows.map((i) => <td key={i.code} className="small">{String(fn(i) ?? "Unknown")}</td>)}</tr>)}</tbody>
        </table></div>
      ) : <p className="unknown">Select issues on the <Link href="/issues">issue list</Link> to compare.</p>}
    </>
  );
}
