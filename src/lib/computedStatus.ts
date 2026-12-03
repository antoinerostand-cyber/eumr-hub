/**
 * Status computed from the records linked to each question (no judgement involved):
 *   Resolved            — a written authority decision (accepted for a defined scope or broader) on a linked solution or pilot
 *   Partially resolved  — linked evidence of a demonstrated result in a named case (supports)
 *   Under validation    — a linked pilot, or linked evidence of a test in progress (supports)
 *   Candidate solutions — a linked solution
 *   Open                — none of the above
 * Runs under RLS: only records the viewer may read are counted.
 */
import type { Db } from "./db";
import { RANK } from "./monthly";

export type Basis = { kind: "decision" | "evidence" | "pilot" | "solution"; code: string; href: string; label: string };
export type Computed = { status: string; basis: Basis[] };

export async function computedStatuses(db: Db, subIssueIds?: string[]): Promise<Map<string, Computed>> {
  const r = await db.query<{ qid: string; kind: Basis["kind"]; level: string; code: string; label: string; href: string }>(`
    with q as (select id from app.sub_issues where taxonomy_version = app.active_taxonomy() and active
               and ($1::uuid[] is null or id = any($1::uuid[])) and ($1::uuid[] is not null or workspace = app.current_ws())),
    sol as (select l.sub_issue_id as qid, s.id as sid, s.code, s.title from app.solution_issue_links l join app.solutions s on s.id = l.solution_id
            join app.records rs on rs.id = s.id and not rs.archived where l.sub_issue_id in (select id from q)),
    pil as (select l.sub_issue_id as qid, p.id as pid, p.code, p.title from app.pilot_questions l join app.pilots p on p.id = l.pilot_id where l.sub_issue_id in (select id from q))
    select qid, 'solution' as kind, 'candidate_solutions' as level, code, title as label, '/solutions/' || code as href from sol
    union all select qid, 'pilot', 'under_validation', code, title, '/pilots/' || code from pil
    union all select l.sub_issue_id, 'evidence', case e.evidence_kind when 'demonstrated_result' then 'partially_resolved' else 'under_validation' end, e.code, left(e.claim, 120), '/evidence/items/' || e.code
      from app.evidence_links l join app.evidence_items e on e.id = l.evidence_id join app.records re on re.id = e.id and not re.archived
      where l.sub_issue_id in (select id from q) and l.stance = 'supports' and e.evidence_kind in ('demonstrated_result','test_in_progress')
    union all select x.qid, 'decision', 'resolved', d.code, coalesce(d.authority, 'authority') || ' decision', '/records/' || d.id || '/history'
      from app.regulatory_decisions d join (select qid, sid, null::uuid as pid from sol union all select qid, null, pid from pil) x
        on (d.solution_id = x.sid or d.pilot_id = x.pid)
      where d.decision_kind = 'written_decision' and d.recognition_status in ('accepted_defined_scope','broader_recognition')`,
    [subIssueIds ?? null]);
  const out = new Map<string, Computed>();
  for (const row of r.rows) {
    const cur = out.get(row.qid) ?? { status: "open", basis: [] };
    cur.basis.push({ kind: row.kind, code: row.code, href: row.href, label: row.label });
    if (RANK[row.level] > RANK[cur.status]) cur.status = row.level;
    out.set(row.qid, cur);
  }
  return out;
}

export const computedOf = (m: Map<string, Computed>, id: string): Computed => m.get(id) ?? { status: "open", basis: [] };
