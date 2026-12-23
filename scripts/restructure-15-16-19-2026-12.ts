/**
 * Restructuring of oil & gas issues #15, #16 and #19 decided by the project owner on 23 Dec 2026 after discussion with
 * Thierry (decision D53; migration 026).
 *  1. renames the three issues;
 *  2. #15 keeps two questions: 15.01 (procedure and evidence for country-level MRV equivalence) takes over the former 15.02
 *     and 15.03; 15.02 becomes a new question (criteria for robust equivalent verification). The former 15.02 and 15.03 are
 *     deleted with their observations and links; their source and solution links move to 15.01 when 15.01 does not have
 *     them already;
 *  3. #19: 19.03 becomes a new question (public list of registries recognised for EUMR compliance); the former 19.03
 *     (secure transfer of reports to authorities) is deleted with its observations and links;
 *  4. new titles for 15.01, 15.02, 16.01–16.03, 19.01–19.03 (same list as scripts/retitle-questions-2026-12.ts);
 *  5. validation route "Commission act" for 15.01 and 15.02; proposed links (status Submitted, to validate):
 *     15.02 → IA-004 and deadline Art. 28(5); 19.03 → deadline Art. 28(1); 19.01, 19.02 → IA-003.
 * The new questions have no history: they appear as "not assessed" until their first review. Idempotent.
 *   npx tsx scripts/restructure-15-16-19-2026-12.ts            (dry-run)
 *   npx tsx scripts/restructure-15-16-19-2026-12.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";
import { purge } from "./remove-issues-2026-12";
import { TITLES } from "./retitle-questions-2026-12";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const DECIDED = "2026-12-23";

export const ISSUE_TITLES_D53: [string, string][] = [
  ["15", "Non-EU country-level MRV equivalence"],
  ["16", "Member State implementation and enforcement"],
  ["19", "Registries to transfer information from producers to importers"],
];
export const RETITLED_D53 = ["15.01", "15.02", "16.01", "16.02", "16.03", "19.01", "19.02", "19.03"];

/** Former questions whose source and solution links move to another question before deletion. */
const LINKS_MOVE_TO: Record<string, string> = { "15.02": "15.01", "15.03": "15.01" };

export const NEW_QUESTIONS: { code: string; criterion: string; contributors: string; route: string }[] = [
  { code: "15.02", route: "commission_act",
    criterion: "Commission implementing act (Art. 28(5)) adopted, setting the criteria for verification that is sufficiently robust, i.e. equivalent to Articles 8 and 9: protocol and version, accreditation body, accredited entity and scope, geography, independence, supervision of local teams. Then one verification outside the EU assessed against these criteria.",
    contributors: "European Commission; accreditation bodies; verifiers; OGMP 2.0 / IMEO" },
  { code: "19.03", route: "to_confirm",
    criterion: "A publicly accessible list of the registries recognised for EUMR compliance, stating the recognition criteria, who recognises and maintains the list, and how a registry is added or withdrawn.",
    contributors: "European Commission; competent authorities; registry providers" },
];

export const WORDING_15_01 =
  "Includes the evidence on national MRV, independent verification, supervision and enforcement (formerly 15.02) and the scope of a recognition: products, territory and period (formerly 15.03). Commission implementing act on the procedure due under Art. 28(6).";

/** Proposed links created by this decision (own import keys, so that the archived links of the former questions never block them). */
const ACT_LINKS: { act: string; code: string; rationale: string }[] = [
  { act: "ia-robust-verification", code: "15.02", rationale: "Criteria for robust equivalent verification (D53)." },
  { act: "ia-information-transfer", code: "19.01", rationale: "Registry data structures aligned with the information to transfer (D53)." },
  { act: "ia-information-transfer", code: "19.02", rationale: "One certificate attached to each imported volume (D53)." },
];
const DEADLINE_LINKS: { code: string; article: string; why: string }[] = [
  { code: "15.02", article: "Art. 28(5)", why: "the Commission act on sufficiently robust (equivalent) verification is due 31 Dec 2027" },
  { code: "19.03", article: "Art. 28(1)", why: "importers must show equivalent producer-level MRV for 2029 supply (first report 31 May 2030)" },
];

export async function restructure151619(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators','readers')")).rows;
    const envelope = async (type: string, key: string | null, readers: boolean) => {
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`,
        [id, type, SYSTEM, key, type === "sub_issues" ? "draft" : "submitted"]);
      for (const g of groups) {
        if (g.slug === "readers" && !readers) continue;
        await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4) on conflict do nothing", [id, g.id, g.slug === "coordinators" ? 3 : g.slug === "readers" ? 1 : 2, SYSTEM]);
      }
      return id;
    };
    const active = async (code: string) =>
      (await c.query<{ id: string; parent_issue_id: string; lead_community_id: string | null }>(
        "select id, parent_issue_id, lead_community_id from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0];

    // 1. issue titles
    for (const [code, title] of ISSUE_TITLES_D53) {
      const r = await c.query("update app.issues set title = $2 where workspace = 'og' and code = $1 and title <> $2 returning id", [code, title]);
      if (r.rowCount) { await c.query("update app.records set locally_modified = true where id = $1", [r.rows[0].id]); report.push(`renamed issue ${code} → ${title}`); }
      else report.push(`kept    title of issue ${code}`);
    }

    // 2–3. former questions (imported from the workbook: import key v03|<code>), moved links, deletion
    const removed = (await c.query<{ code: string; legacy_codes: string[]; applied_at: string | null }>(
      "select code, legacy_codes, applied_at from app.removed_questions where workspace = 'og' and removed_on = $1 order by code", [DECIDED])).rows;
    if (!removed.length) throw new Error("Migration 026 not applied: run npm run db:migrate first.");
    for (const r of removed) {
      if (r.applied_at) { report.push(`kept    former ${r.code} (already removed)`); continue; }
      // the removal is applied once (applied_at, migration 025): afterwards the code belongs to the new question
      await c.query("update app.removed_questions set applied_at = now() where workspace = 'og' and code = $1", [r.code]);
      const former = (await c.query<{ id: string }>(
        "select id from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = 'v03'", [r.code])).rows[0]?.id;
      const legacy = (await c.query<{ id: string }>("select id from app.sub_issues where workspace = 'og' and taxonomy_version = 'v02' and code = any($1)", [r.legacy_codes])).rows.map((x) => x.id);
      if (!former && !legacy.length) { report.push(`kept    former ${r.code} (already removed)`); continue; }
      const target = LINKS_MOVE_TO[r.code] ? await active(LINKS_MOVE_TO[r.code]) : undefined;
      if (former && target) {
        const src = await c.query(`update app.sub_issue_sources x set sub_issue_id = $2 where x.sub_issue_id = $1
            and not exists (select 1 from app.sub_issue_sources y where y.sub_issue_id = $2 and y.source_id = x.source_id)`, [former, target.id]);
        const sol = await c.query(`update app.solution_issue_links x set sub_issue_id = $2 where x.sub_issue_id = $1
            and not exists (select 1 from app.solution_issue_links y where y.sub_issue_id = $2 and y.solution_id = x.solution_id)`, [former, target.id]);
        report.push(`moved   ${src.rowCount} source link(s) and ${sol.rowCount} solution link(s) from former ${r.code} to ${LINKS_MOVE_TO[r.code]}`);
      }
      await purge(c, [former, ...legacy].filter((x): x is string => !!x), [], report);
      report.push(`removed former question ${r.code}${r.legacy_codes.length ? ` (and legacy ${r.legacy_codes.join(", ")})` : ""}`);
    }

    // new questions (no history)
    const titles = new Map(TITLES.og);
    for (const n of NEW_QUESTIONS) {
      if (await active(n.code)) { report.push(`kept    question ${n.code} (already present)`); continue; }
      const sibling = await active(`${n.code.slice(0, 2)}.01`);
      if (!sibling) throw new Error(`Question ${n.code.slice(0, 2)}.01 not found.`);
      const id = await envelope("sub_issues", null, true);
      await c.query(`insert into app.sub_issues(id, code, parent_issue_id, lead_community_id, title, success_criterion, potential_contributors, workspace, taxonomy_version, active, validation_route, review_date)
        values ($1,$2,$3,$4,$5,$6,$7,'og','v03',true,$8,$9)`,
        [id, n.code, sibling.parent_issue_id, sibling.lead_community_id, titles.get(n.code) ?? n.code, n.criterion, n.contributors, n.route, DECIDED]);
      report.push(`created question ${n.code} (not assessed)`);
    }

    // 4. titles
    for (const code of RETITLED_D53) {
      const q = await active(code);
      const title = titles.get(code);
      if (!q || !title) { report.push(`MISSING question ${code}`); continue; }
      const r = await c.query("update app.sub_issues set title = $2 where id = $1 and title <> $2", [q.id, title]);
      if (r.rowCount) { await c.query("update app.records set locally_modified = true where id = $1", [q.id]); report.push(`retitled ${code} → ${title}`); }
    }

    // 5. wording and validation route of 15.01; route of 15.02
    const q1501 = (await c.query<{ id: string; success_criterion: string | null }>(
      "select id, success_criterion from app.sub_issues where workspace = 'og' and code = '15.01' and taxonomy_version = 'v03' and active")).rows[0];
    if (!q1501) report.push("MISSING question 15.01");
    else if (!(q1501.success_criterion ?? "").includes(WORDING_15_01)) {
      await c.query("update app.sub_issues set success_criterion = $2 where id = $1", [q1501.id, [q1501.success_criterion, WORDING_15_01].filter(Boolean).join(" ")]);
      await c.query("update app.records set locally_modified = true where id = $1", [q1501.id]);
      report.push("added   take-over wording to 15.01");
    }
    for (const code of ["15.01", "15.02"]) {
      const r = await c.query("update app.sub_issues set validation_route = 'commission_act' where workspace = 'og' and code = $1 and taxonomy_version = 'v03' and active and validation_route = 'to_confirm'", [code]);
      if (r.rowCount) report.push(`set     validation route of ${code}: Commission act`);
    }

    // proposed links to Commission acts and deadlines
    for (const l of ACT_LINKS) {
      const key = `acts|d49|${l.act}|q|${l.code}`;
      if ((await c.query("select 1 from app.records where record_type = 'instrument_questions' and import_key = $1", [key])).rowCount) continue;
      const act = (await c.query<{ id: string; code: string }>("select i.id, i.code from app.legal_instruments i join app.records r on r.id = i.id where r.import_key = $1", [`acts|${l.act}`])).rows[0];
      const q = await active(l.code);
      if (!act || !q) { report.push(`MISSING ${!act ? `act ${l.act}` : `question ${l.code}`}: link not created`); continue; }
      if ((await c.query("select 1 from app.instrument_questions where instrument_id = $1 and sub_issue_id = $2", [act.id, q.id])).rowCount) continue;
      const id = await envelope("instrument_questions", key, false);
      await c.query("insert into app.instrument_questions(id, instrument_id, sub_issue_id, rationale) values ($1,$2,$3,$4)", [id, act.id, q.id, l.rationale]);
      report.push(`linked  ${l.code} → ${act.code}`);
    }
    const deadlines = new Map((await c.query<{ article: string; id: string }>(
      `select d.article, d.id from app.instrument_deadlines d join app.records r on r.id = d.instrument_id where r.import_key = 'acts|amendment-2026-0325'`)).rows.map((r) => [r.article, r.id]));
    for (const l of DEADLINE_LINKS) {
      const key = `links|d49|dl|${l.code}|${l.article}`;
      if ((await c.query("select 1 from app.records where record_type = 'question_deadlines' and import_key = $1", [key])).rowCount) continue;
      const q = await active(l.code), d = deadlines.get(l.article);
      if (!q || !d) { report.push(`MISSING ${!d ? `deadline ${l.article}` : `question ${l.code}`}: link not created`); continue; }
      if ((await c.query("select 1 from app.question_deadlines where sub_issue_id = $1 and deadline_id = $2", [q.id, d])).rowCount) continue;
      const id = await envelope("question_deadlines", key, false);
      await c.query("insert into app.question_deadlines(id, sub_issue_id, deadline_id, rationale) values ($1,$2,$3,$4)",
        [id, q.id, d, `Proposed deadline (2026-12-23, D53), to validate: ${l.why}.`]);
      report.push(`linked  ${l.code} → deadline ${l.article}`);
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

if (process.argv[1] && process.argv[1].endsWith("restructure-15-16-19-2026-12.ts")) {
  restructure151619(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
