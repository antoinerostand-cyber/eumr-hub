/**
 * Commission implementing acts: legal instruments (law in force, agreed text, future acts), their dated events,
 * the questions they settle and the concrete cases to put to the Commission. All reads run under RLS.
 */
import type { Db } from "./db";

export const KIND: [string, string][] = [
  ["implementing_act", "Implementing act"], ["delegated_act", "Delegated act"], ["legislative_act", "Legislative act"],
  ["recommendation", "Recommendation"], ["guidance", "Guidance"], ["other", "Other"],
];
export const TEXT_STATUS: [string, string][] = [["in_force", "Law in force"], ["agreed_text", "Agreed text (not yet adopted)"], ["proposal", "Proposal"], ["future_act", "Future act"]];
export const STATUS: [string, string][] = [
  ["expected", "Expected"], ["in_preparation", "In preparation"], ["consultation", "Consultation"], ["adopted", "Adopted"],
  ["published", "Published (OJ)"], ["in_force", "In force"], ["withdrawn", "Withdrawn"],
];
export const SCOPE: [string, string][] = [["general", "General"], ["country_procedure", "Procedure for countries (not a decision on a country)"], ["country_decision", "Decision on a given country"]];
export const EVENT_KIND: [string, string][] = [
  ["proposal", "Proposal"], ["agreement", "Provisional agreement"], ["consultation", "Consultation"], ["parliament_position", "Parliament position"],
  ["council_adoption", "Council adoption"], ["adoption", "Adoption"], ["oj_publication", "Publication in the Official Journal"],
  ["entry_into_force", "Entry into force"], ["application", "Date of application"], ["other", "Other"],
];
export const DATE_STATUS: [string, string][] = [["actual", "Actual"], ["planned", "Planned"], ["provisional", "Provisional"]];
export const CASE_STATUS: [string, string][] = [
  ["proposed", "Proposed"], ["in_preparation", "In preparation"], ["ready", "Ready"], ["submitted", "Submitted"], ["answered", "Answered"], ["dropped", "Dropped"],
];
export const EVIDENCE: [string, string][] = [["evidence_available", "Evidence available"], ["missing_document", "Missing document"], ["arbitration_requested", "Arbitration requested"]];
export const EVIDENCE_CLASS: Record<string, string> = { evidence_available: "ev-ok", missing_document: "ev-missing", arbitration_requested: "ev-arb" };
export const PARTY: [string, string][] = [
  ["importers", "Importers"], ["union_producers_importers", "EU producers and importers"], ["operators", "Operators in the EU"],
  ["commission", "Commission"], ["member_states", "Member States"], ["other", "Other"],
];
export const LEGAL_STATUS: [string, string][] = [["in_force", "Law in force"], ["agreed_text", "Agreed text, not yet published"], ["proposal", "Proposal"]];
export const lbl = (list: [string, string][], code: string | null | undefined) => list.find(([c]) => c === code)?.[1] ?? code ?? "—";

export async function listInstruments(db: Db) {
  return (await db.query(`select li.*, p.code as parent_code,
      (select coalesce(json_agg(json_build_object('code', s.code, 'title', s.title) order by s.code), '[]') from app.instrument_questions q join app.sub_issues s on s.id = q.sub_issue_id where q.instrument_id = li.id) as questions,
      (select coalesce(json_agg(json_build_object('code', c.code, 'title', c.title, 'state', l.evidence_state, 'status', c.status) order by c.code), '[]') from app.instrument_cases l join app.commission_cases c on c.id = l.case_id where l.instrument_id = li.id) as cases,
      (select json_build_object('kind', e.event_kind, 'date', e.event_date, 'date_status', e.date_status) from app.instrument_events e where e.instrument_id = li.id and e.event_date is not null order by e.event_date desc limit 1) as last_event
    from app.legal_instruments li left join app.legal_instruments p on p.id = li.parent_id
    where li.workspace = app.current_ws() order by li.code`)).rows;
}

export async function listCases(db: Db) {
  return (await db.query(`select c.*,
      (select coalesce(json_agg(json_build_object('code', li.code, 'title', li.title, 'state', l.evidence_state) order by li.code), '[]') from app.instrument_cases l join app.legal_instruments li on li.id = l.instrument_id where l.case_id = c.id) as instruments
    from app.commission_cases c where c.workspace = app.current_ws() order by c.code`)).rows;
}

export async function instrumentDetail(db: Db, code: string) {
  const i = (await db.query(`select li.*, p.code as parent_code, p.title as parent_title from app.legal_instruments li left join app.legal_instruments p on p.id = li.parent_id where li.code = $1`, [code])).rows[0];
  if (!i) return null;
  const q = async (sql: string) => (await db.query(sql, [i.id])).rows;
  const [events, questions, cases, children, deadlines] = await Promise.all([
    q(`select e.*, r.created_at from app.instrument_events e join app.records r on r.id = e.id where e.instrument_id = $1 order by e.event_date nulls last, r.created_at`),
    q(`select l.id as link_id, l.rationale, s.code, s.title, s.active from app.instrument_questions l join app.sub_issues s on s.id = l.sub_issue_id where l.instrument_id = $1 order by s.code`),
    q(`select l.id as link_id, l.evidence_state, l.note, c.code, c.title, c.status, c.question_to_commission from app.instrument_cases l join app.commission_cases c on c.id = l.case_id where l.instrument_id = $1 order by c.code`),
    q(`select code, title, status, due_date from app.legal_instruments where parent_id = $1 order by code`),
    q(`select * from app.instrument_deadlines where instrument_id = $1 order by deadline_date, article`),
  ]);
  return { ...i, events, questions, cases, children, deadlines };
}

export async function caseDetail(db: Db, code: string) {
  const c = (await db.query(`select * from app.commission_cases where code = $1`, [code])).rows[0];
  if (!c) return null;
  const instruments = (await db.query(`select l.id as link_id, l.evidence_state, l.note, li.code, li.title, li.status, li.due_date from app.instrument_cases l
    join app.legal_instruments li on li.id = l.instrument_id where l.case_id = $1 order by li.code`, [c.id])).rows;
  return { ...c, instruments };
}

export async function instrumentsForQuestion(db: Db, subIssueId: string) {
  return (await db.query(`select li.code, li.title, li.status, li.due_date, li.text_status, l.rationale from app.instrument_questions l
    join app.legal_instruments li on li.id = l.instrument_id where l.sub_issue_id = $1 order by li.code`, [subIssueId])).rows;
}

/** Every dated obligation set by the instruments of the current workspace, in date order. */
export async function listDeadlines(db: Db) {
  return (await db.query(`select d.*, li.code as instrument_code from app.instrument_deadlines d join app.legal_instruments li on li.id = d.instrument_id
    where li.workspace = app.current_ws() order by d.deadline_date, d.article`)).rows;
}
