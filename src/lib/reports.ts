/**
 * Deterministic report builders from authorised structured data (no AI). Each report lists the
 * record IDs it includes; a saved snapshot is readable only by users who can read all of them.
 */
import { switchWorkspace, type Db } from "./db";
import { defaultMonth, monthView, stageTerms } from "./monthly";
import { dashboard, getIssue, issueDetail, listIssues, listPilots, listActions } from "./queries";

export type Report = {
  template: string;
  title: string;
  asOf: string;
  generatedAt: string;
  scopeNote: string;
  recordIds: string[];
  data: Record<string, unknown>;
};

const DISCLAIMER =
  "Provisional working assessment for authorised recipients. The status of a question is an editorial judgement for the stated scope; it is not a legal compliance determination, regulatory approval or proof of emission reductions. An empty section means no linked accessible record, not that no solution exists.";

export async function buildReport(db: Db, template: string, param: string): Promise<Report | null> {
  const now = new Date().toISOString();
  if (template === "issue") {
    const issue = await getIssue(db, param);
    if (!issue) return null;
    await switchWorkspace(db, issue.workspace);
    const d = await issueDetail(db, issue.id);
    const period = await defaultMonth(db);
    const month = period ? await monthView(db, period) : null;
    const activeQs = month ? month.rows.filter((r) => r.parent === issue.code) : [];
    const ids = [issue.id, ...d.subIssues.map((x) => x.id), ...d.sources.map((x) => x.id), ...d.solutions.map((x) => x.link_id), ...d.pilots.map((x) => x.id),
      ...d.roles.map((x) => x.id), ...d.actions.map((x) => x.id), ...d.evidence.map((x) => x.id), ...d.precedents.map((x) => x.id),
      ...activeQs.flatMap((q) => [q.id, ...(q.obs ? [q.obs.id] : [])])];
    return {
      template, title: `Issue brief #${issue.code} – ${issue.title}`, asOf: new Date(issue.updated_at ?? Date.now()).toISOString(), generatedAt: now,
      scopeNote: DISCLAIMER, recordIds: [...new Set(ids)],
      data: { issue, ...d, activeQs, period, terms: await stageTerms(db) },
    };
  }
  if (template === "executive") {
    const dash = await dashboard(db);
    const issues = await listIssues(db, {});
    const pilots = await listPilots(db, {});
    const actions = await listActions(db, { status: "open,in_progress" });
    const period = await defaultMonth(db);
    const month = period ? await monthView(db, period) : null;
    const ids = [...issues.map((i) => i.id), ...pilots.map((p) => p.id), ...actions.map((a) => a.id)];
    return {
      template, title: "Executive report", asOf: dash.totals.as_of ? new Date(dash.totals.as_of).toISOString() : now, generatedAt: now,
      scopeNote: DISCLAIMER, recordIds: [...ids, ...(month ? month.rows.filter((r) => r.obs).map((r) => r.obs!.id) : [])],
      data: { dash, issues, pilots, actions, month, terms: await stageTerms(db) },
    };
  }
  if (template === "organisation") {
    const org = (await db.query(`select o.*, r.contains_personal_data from app.organisations o join app.records r on r.id = o.id where o.code = $1`, [param])).rows[0];
    if (!org) return null;
    const q = async (sql: string) => (await db.query(sql, [org.id])).rows;
    const [issues, roles, solutions] = await Promise.all([
      q(`select i.id, i.code, i.title, i.readiness, i.unproven, i.next_test from app.organisation_issues l join app.issues i on i.id = l.issue_id where l.organisation_id = $1 order by i.code`),
      q(`select a.id, a.role, a.contribution, a.candidate_text, i.code as issue_code from app.stakeholder_assignment_organisations m join app.stakeholder_assignments a on a.id = m.assignment_id
          join app.issues i on i.id = a.issue_id where m.organisation_id = $1 order by i.code`),
      q(`select s.id, s.code, s.title, s.maturity, s.regulatory_status, s.gap_next_step from app.solution_organisations l join app.solutions s on s.id = l.solution_id where l.organisation_id = $1`),
    ]);
    const issueIds = issues.map((i) => i.id);
    const sources = issueIds.length
      ? (await db.query(`select distinct s.id, s.code, s.title, s.uri, s.edition_text from app.issue_sources l join app.sources s on s.id = l.source_id
          where l.issue_id = any($1::uuid[]) and s.is_public_source order by s.code`, [issueIds])).rows
      : [];
    const actions = issueIds.length ? (await db.query(`select a.id, a.code, a.question, a.status, i.code as issue_code from app.investigation_actions a join app.issues i on i.id = a.issue_id where a.issue_id = any($1::uuid[]) and a.status in ('open','in_progress')`, [issueIds])).rows : [];
    return {
      template, title: `Meeting brief – ${org.name}`, asOf: now, generatedAt: now,
      scopeNote: DISCLAIMER + " Listing in this brief does not imply participation, mandate or endorsement. Public evidence only; no internal intelligence is included.",
      recordIds: [org.id, ...issueIds, ...roles.map((r) => r.id), ...solutions.map((s) => s.id), ...sources.map((s) => s.id), ...actions.map((a) => a.id)],
      data: { org, issues, roles, solutions, sources, actions },
    };
  }
  return null;
}
