/**
 * Removal of issues 05 (methane-intensity allocation) and 17 (non-operated assets and joint ventures) from the oil & gas
 * workspace, decided by the project owner on 7 Dec 2026 (decision D41; list in app.removed_issues, migration 022).
 *  1. deletes the issues, their questions (v03 and legacy v02), monthly observations and every link to them;
 *     the record envelopes are kept, archived, because the revision history is append-only;
 *     the issue lists of organisations (text) lose the removed codes;
 *  2. adds the owner-approved wording to the questions that take over the content (01.02, 02.02, 10.01, 13.02).
 * Idempotent.
 *   npx tsx scripts/remove-issues-2026-12.ts            (dry-run)
 *   npx tsx scripts/remove-issues-2026-12.ts --commit
 */
import { Client } from "pg";
import { loadEnv } from "./env";
import { stripIssueCodes } from "../src/importer/removed";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";

export const TAKEOVER_WORDING: [string, string][] = [
  ["01.02", "Include allocation of volumes and intensity across commingled flows, partial lots and periods (formerly 05.01, 05.03)."],
  ["02.02", "Include non-operated joint-venture assets: ownership, operator access rights and actual measurement coverage (formerly 17.01)."],
  ["10.01", "Include allocation to co-products (formerly 05.03)."],
  ["13.02", "Include non-operated joint ventures: accountable party, intervention and repair rights, cost allocation and escalation (formerly 17.02)."],
];

/** Tables that point to a question, then to an issue (column names). Observations first (they can correct each other). */
const BY_QUESTION: [string, string][] = [
  ["observations", "sub_issue_id"], ["assessments", "sub_issue_id"], ["challenges", "sub_issue_id"], ["evidence_links", "sub_issue_id"],
  ["instrument_questions", "sub_issue_id"], ["investigation_actions", "sub_issue_id"], ["pilot_questions", "sub_issue_id"],
  ["question_deadlines", "sub_issue_id"], ["requirement_issue_links", "sub_issue_id"], ["solution_issue_links", "sub_issue_id"],
  ["stakeholder_assignments", "sub_issue_id"], ["sub_issue_sources", "sub_issue_id"],
  ["sub_issue_lineage", "active_sub_issue_id"], ["sub_issue_lineage", "legacy_sub_issue_id"],
];
const BY_ISSUE: [string, string][] = [
  ["assessments", "issue_id"], ["challenges", "issue_id"], ["evidence_links", "issue_id"], ["investigation_actions", "issue_id"],
  ["issue_communities", "issue_id"], ["issue_links", "from_issue_id"], ["issue_links", "to_issue_id"], ["issue_sources", "issue_id"],
  ["organisation_issues", "issue_id"], ["pilot_issues", "issue_id"], ["precedent_issue_links", "issue_id"],
  ["requirement_issue_links", "issue_id"], ["solution_issue_links", "issue_id"], ["stakeholder_assignments", "issue_id"],
];

/**
 * Delete questions and issues with every row that points to them; the record envelopes are kept, archived, because the
 * revision history is append-only. Shared by the removal scripts.
 */
export async function purge(c: Client, questions: string[], issues: string[], report: string[]) {
  const gone: string[] = [];
  const del = async (table: string, col: string, ids: string[]) => {
    if (!ids.length) return;
    const r = await c.query<{ id: string }>(`delete from app.${table} where ${col} = any($1::uuid[]) returning id`, [ids]);
    if (r.rowCount) report.push(`deleted ${String(r.rowCount).padStart(3)} ${table}`);
    gone.push(...r.rows.map((x) => x.id));
  };
  // organisations attached to a stakeholder assignment of these issues/questions
  const assignments = (await c.query<{ id: string }>("select id from app.stakeholder_assignments where issue_id = any($1::uuid[]) or sub_issue_id = any($2::uuid[])", [issues, questions])).rows.map((r) => r.id);
  await del("stakeholder_assignment_organisations", "assignment_id", assignments);
  for (const [t, col] of BY_QUESTION) await del(t, col, questions);
  for (const [t, col] of BY_ISSUE) await del(t, col, issues);
  await del("sub_issues", "id", questions);
  await del("issues", "id", issues);
  if (gone.length) await c.query("update app.records set archived = true where id = any($1::uuid[])", [gone]);
}

export async function removeIssues(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const removed = (await c.query<{ code: string }>("select code from app.removed_issues where workspace = 'og' order by code")).rows.map((r) => r.code);
    const issues = (await c.query<{ id: string }>("select id from app.issues where workspace = 'og' and code = any($1)", [removed])).rows.map((r) => r.id);
    const questions = (await c.query<{ id: string }>("select id from app.sub_issues where parent_issue_id = any($1::uuid[])", [issues])).rows.map((r) => r.id);
    await purge(c, questions, issues, report);
    // organisations list their issue IDs as text
    const set = new Set(removed);
    for (const o of (await c.query<{ id: string; issue_ids_raw: string }>("select id, issue_ids_raw from app.organisations where workspace = 'og' and issue_ids_raw is not null")).rows) {
      const v = stripIssueCodes(o.issue_ids_raw, set);
      if (v !== o.issue_ids_raw) { await c.query("update app.organisations set issue_ids_raw = $2 where id = $1", [o.id, v]); report.push(`updated issue list of organisation (${o.issue_ids_raw} → ${v})`); }
    }
    report.push(issues.length ? `removed issues ${removed.join(", ")} (${questions.length} questions)` : `issues ${removed.join(", ")} already removed`);

    for (const [code, text] of TAKEOVER_WORDING) {
      const q = (await c.query<{ id: string; success_criterion: string | null }>("select id, success_criterion from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active and workspace = 'og'", [code])).rows[0];
      if (!q) { report.push(`MISSING question ${code}`); continue; }
      if ((q.success_criterion ?? "").includes(text)) { report.push(`kept    wording of ${code}`); continue; }
      await c.query("update app.sub_issues set success_criterion = $2 where id = $1", [q.id, [q.success_criterion, text].filter(Boolean).join(" ")]);
      await c.query("update app.records set locally_modified = true where id = $1", [q.id]);
      report.push(`added   wording to ${code}`);
    }
    await c.query(commit ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
  return { report, committed: commit };
}

if (process.argv[1] && process.argv[1].endsWith("remove-issues-2026-12.ts")) {
  removeIssues(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
