/**
 * Pending proposals (records created by the seed scripts and still awaiting review), grouped by question,
 * plus new solution records. Read under RLS.
 */
import type { Db } from "./db";

export const PENDING = ["submitted", "triaged", "in_review", "changes_requested"];
export type ProposalKind = "solution_link" | "pilot_link" | "evidence" | "deadline_link";
export type Proposal = {
  kind: ProposalKind; ids: string[]; label: string; code: string; href: string; rationale: string | null; evidenceKind?: string;
  questionId: string; questionCode: string; questionTitle: string; workspace: string; createdBy: string | null;
};

export async function listProposals(db: Db, ws: string): Promise<{ items: Proposal[]; newSolutions: { id: string; code: string; title: string; provider: string | null; description: string | null; gap: string | null; questions: string[]; created_by: string | null }[] }> {
  const items = (await db.query<Proposal & { ids: string[] }>(`
    select 'solution_link' as kind, array[l.id] as ids, s.title as label, s.code, '/solutions/' || s.code as href, l.mechanism as rationale, null as "evidenceKind",
           q.id as "questionId", q.code as "questionCode", q.title as "questionTitle", q.workspace, r.created_by as "createdBy"
      from app.solution_issue_links l join app.records r on r.id = l.id join app.solutions s on s.id = l.solution_id join app.sub_issues q on q.id = l.sub_issue_id
     where r.review_status = any($1) and not r.archived and q.workspace = $2
    union all
    select 'pilot_link', array[l.id], p.title, p.code, '/pilots/' || p.code, l.rationale, null, q.id, q.code, q.title, q.workspace, r.created_by
      from app.pilot_questions l join app.records r on r.id = l.id join app.pilots p on p.id = l.pilot_id join app.sub_issues q on q.id = l.sub_issue_id
     where r.review_status = any($1) and not r.archived and q.workspace = $2
    union all
    select 'evidence', array[e.id, l.id], e.claim, e.code, '/evidence/items/' || e.code, e.limitations, e.evidence_kind, q.id, q.code, q.title, q.workspace, r.created_by
      from app.evidence_items e join app.records r on r.id = e.id join app.evidence_links l on l.evidence_id = e.id join app.sub_issues q on q.id = l.sub_issue_id
     where r.review_status = any($1) and not r.archived and q.workspace = $2
    union all
    select 'deadline_link', array[l.id], coalesce('due ' || to_char(d.deadline_date, 'YYYY-MM-DD'), 'no date') || ' — ' || d.obligation, d.article, '/acts#deadlines', l.rationale, null, q.id, q.code, q.title, q.workspace, r.created_by
      from app.question_deadlines l join app.records r on r.id = l.id join app.instrument_deadlines d on d.id = l.deadline_id join app.sub_issues q on q.id = l.sub_issue_id
     where r.review_status = any($1) and not r.archived and q.workspace = $2
    order by "questionCode", kind, code`, [PENDING, ws])).rows;
  const newSolutions = (await db.query(`
    select s.id, s.code, s.title, s.provider_text as provider, s.description, s.gap_next_step as gap, r.created_by,
           coalesce((select array_agg(q.code order by q.code) from app.solution_issue_links l join app.sub_issues q on q.id = l.sub_issue_id where l.solution_id = s.id), '{}') as questions
      from app.solutions s join app.records r on r.id = s.id
     where r.review_status = any($1) and not r.archived and s.workspace = $2 order by s.code`, [PENDING, ws])).rows;
  return { items, newSolutions };
}
