/**
 * PROVISIONAL grouping of the workbook's free-text candidate actors into families, for exploratory charts only.
 * Rules are keyword-based and ordered; the original strings are never modified. Unmatched → "Other".
 */
import type { Db } from "./db";

export const FAMILIES = [
  { id: "regulators", label: "Regulators & public authorities" },
  { id: "verifiers", label: "Verifiers & accreditation" },
  { id: "buyers", label: "Importers & traders" },
  { id: "upstream", label: "Producers & operators" },
  { id: "providers", label: "Solution & service providers" },
  { id: "research", label: "Research, NGOs & experts" },
  { id: "other", label: "Other / unclassified" },
] as const;
export type FamilyId = (typeof FAMILIES)[number]["id"];

const RULES: [FamilyId, RegExp][] = [
  ["verifiers", /verif|bureau veritas|\bdnv\b|\bsgs\b|\bnabs?\b|accreditation|auditor/i],
  ["regulators", /authorit|commission|regulator|member state|national implementation|courts|network of competent/i],
  ["providers", /provider|attributes|\bmiq\b|context labs|\bslb\b|baker hughes|ghgsat|questor|registry|scheme participants|contractor|software/i],
  ["buyers", /importer|trader|trading|intermediar|procurement|portfolio/i],
  ["upstream", /producer|operator|exporter|\bjv\b|asset|mine|coal|reporting teams|mrv teams/i],
  ["research", /\bedf\b|catf|oies|\biea\b|unep|imeo|world bank|unece|research|\bnpl\b|eemdl|expert|evaluator|\bcen\b|standards|iogp|association|governance|legal|inventory|accounting|specialist|carbon limits/i],
];

export function classifyActor(token: string): FamilyId {
  for (const [f, re] of RULES) if (re.test(token)) return f;
  return "other";
}

export type ActorRow = { issue: string; role: string; token: string; family: FamilyId };

export async function actorRows(db: Db): Promise<ActorRow[]> {
  const r = await db.query<{ issue: string; role: string; candidate_text: string }>(
    `select i.code as issue, a.role, a.candidate_text from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.workspace = app.current_ws() and i.active order by i.code`);
  const out: ActorRow[] = [];
  for (const row of r.rows) {
    for (const t of row.candidate_text.split(";").map((x) => x.trim()).filter(Boolean)) {
      out.push({ issue: row.issue, role: row.role, token: t, family: classifyActor(t) });
    }
  }
  return out;
}
