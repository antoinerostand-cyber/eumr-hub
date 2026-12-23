/**
 * Restructuring of issues #07, #08 and #09 decided by the project owner on 9 Dec 2026 (decision D43; migration 023).
 *  1. deletes question 07.03 (and the legacy v02 question 07.04 that only maps to it) with its observations and links;
 *  2. swaps 07.01 and 07.02: accreditation becomes 07.01, verifier capacity becomes 07.02. Each question keeps its own
 *     history (observations, sources, links, deadlines); the import keys and hashes of the workbook slots are swapped with
 *     the codes, so neither the original workbook nor an export of the platform renumbers them back;
 *  3. renames #08 "Certification of alternative MRV approaches" and #09 "Technical verification equivalence";
 *  4. if December 2026 is open (draft), records draft reviews for the new 07.01 (blocked) and 07.02 (who is able).
 * Idempotent. Superseded in part by D52 (14 Dec 2026): removals already applied and the issue titles are left alone.
 *   npx tsx scripts/restructure-07-2026-12.ts            (dry-run)
 *   npx tsx scripts/restructure-07-2026-12.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";
import { purge } from "./remove-issues-2026-12";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";

export const ISSUE_TITLES: [string, string][] = [
  ["08", "Certification of alternative MRV approaches"],
  ["09", "Technical verification equivalence"],
];
/** Tables whose rows belong to one question (their import keys carry the question code). Lineage keys carry legacy codes. */
const OWNED = ["observations", "assessments", "challenges", "evidence_links", "instrument_questions", "investigation_actions", "pilot_questions",
  "question_deadlines", "requirement_issue_links", "solution_issue_links", "stakeholder_assignments", "sub_issue_sources"];

export const DECEMBER_07: { code: string; readiness: string; setting: string; observed: string; next: string; note: string }[] = [
  { code: "07.01", readiness: "open", setting: "EU accreditation of verifiers",
    observed: "Blocked: the EU-level information needed to accredit verifiers for this Regulation (Arts 8–9) is missing, according to the experts.",
    next: "Obtain the missing EU information on the accreditation of verifiers (scope, competent bodies, cross-border oversight).",
    note: "Status unchanged (Open): blocked. Owner and experts, 9 Dec 2026. Formerly 07.02." },
  { code: "07.02", readiness: "candidate_solutions", setting: "Verifier capacity",
    observed: "No new evidence on the number of verifiers, their capacity or their availability.",
    next: "Identify who is able to verify: named verifiers, accredited scope, geographical coverage, staff, capacity and lead times.",
    note: "Status unchanged. Formerly 07.01." },
];

const swapToken = (key: string, a: string, b: string) =>
  key.replace(new RegExp(`(^|\\|)(${a.replace(".", "\\.")}|${b.replace(".", "\\.")})(?=\\||$)`, "g"), (_m, pre: string, code: string) => pre + (code === a ? b : a));

export async function restructure07(connectionString: string, commit: boolean, december = "2026-12") {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const q = async (code: string, version = "v03") =>
      (await c.query<{ id: string }>("select id from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = $2", [code, version])).rows[0]?.id;

    // 1. removed questions (v03 code + legacy codes that only map to it)
    // only removals not yet applied: a later decision may reuse a removed code (D52 reuses 07.03)
    for (const r of (await c.query<{ code: string; legacy_codes: string[] }>("select code, legacy_codes from app.removed_questions where workspace = 'og' and applied_at is null and removed_on = '2026-12-09'")).rows) { // D43 only: later decisions have their own scripts
      const ids = [await q(r.code), ...(await Promise.all(r.legacy_codes.map((l) => q(l, "v02"))))].filter((x): x is string => !!x);
      await c.query("update app.removed_questions set applied_at = now() where workspace = 'og' and code = $1", [r.code]);
      if (!ids.length) { report.push(`question ${r.code} already removed`); continue; }
      await purge(c, ids, [], report);
      report.push(`removed question ${r.code}${r.legacy_codes.length ? ` (and legacy ${r.legacy_codes.join(", ")})` : ""}`);
    }

    // 2. swap 07.01 <-> 07.02 (once)
    const pending = (await c.query<{ old_code: string; new_code: string }>("select old_code, new_code from app.renumbered_questions where workspace = 'og' and applied_at is null order by old_code")).rows;
    if (pending.length === 2 && pending[0].old_code === pending[1].new_code && pending[1].old_code === pending[0].new_code) {
      const [a, b] = [pending[0].old_code, pending[1].old_code];
      const ida = await q(a), idb = await q(b);
      if (!ida || !idb) throw new Error(`Questions ${a} and ${b} not found.`);
      // records of the two questions and of the rows they own
      const recs = (await c.query<{ id: string; import_key: string; import_hash: string | null }>(
        `select r.id, r.import_key, r.import_hash from app.records r where r.import_key is not null and (r.id = any($1::uuid[])
           ${OWNED.map((t) => `or r.id in (select id from app.${t} where sub_issue_id = any($1::uuid[]))`).join(" ")})`, [[ida, idb]])).rows;
      const hashByKey = new Map(recs.map((r) => [r.import_key, r.import_hash]));
      const moves = recs.map((r) => ({ ...r, key: swapToken(r.import_key, a, b) })).filter((r) => r.key !== r.import_key);
      for (const m of moves) await c.query("update app.records set import_key = $2 where id = $1", [m.id, `swap|${m.id}`]);
      for (const m of moves) {
        const partner = hashByKey.has(m.key);
        await c.query(`update app.records set import_key = $2${partner ? ", import_hash = $3" : ""} where id = $1`, partner ? [m.id, m.key, hashByKey.get(m.key)] : [m.id, m.key]);
      }
      await c.query("update app.sub_issues set code = '99.99' where id = $1", [ida]);
      await c.query("update app.sub_issues set code = $2 where id = $1", [idb, a]);
      await c.query("update app.sub_issues set code = $2 where id = $1", [ida, b]);
      await c.query("update app.renumbered_questions set applied_at = now() where workspace = 'og' and old_code in ($1, $2)", [a, b]);
      report.push(`swapped ${a} ↔ ${b} (${moves.length} import keys moved with their question)`);
    } else report.push(pending.length ? `renumbering not applied: unexpected pending list ${JSON.stringify(pending)}` : "kept    renumbering (already applied)");

    // 3. issue titles (superseded by D52 once it is applied)
    const later = (await c.query("select 1 from app.removed_questions where workspace = 'og' and removed_on = '2026-12-14'")).rowCount;
    for (const [code, title] of later ? [] : ISSUE_TITLES) {
      const r = await c.query("update app.issues set title = $2 where workspace = 'og' and code = $1 and title <> $2 returning id", [code, title]);
      if (r.rowCount) { await c.query("update app.records set locally_modified = true where id = $1", [r.rows[0].id]); report.push(`renamed issue ${code} → ${title}`); }
      else report.push(`kept    title of issue ${code}`);
    }

    // 4. December draft reviews (only if the month is already open as a draft)
    const month = (await c.query<{ status: string }>("select status from app.review_months where workspace = 'og' and period = $1", [december])).rows[0];
    if (month?.status !== "draft") report.push(`${december} not open as a draft: no review recorded (enter them in Monthly review)`);
    else {
      const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
      for (const r of DECEMBER_07) {
        const id = await q(r.code);
        if (!id) continue;
        if ((await c.query("select 1 from app.observations where period = $1 and sub_issue_id = $2 and is_current", [december, id])).rowCount) { report.push(`kept    ${december} review of ${r.code} (already recorded)`); continue; }
        const oid = crypto.randomUUID();
        await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by) values ($1,'observations',$2,$2,$2)`, [oid, SYSTEM]);
        for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [oid, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
        await c.query(`insert into app.observations(id, period, sub_issue_id, workspace, readiness, setting, observed_milestone, next_milestone, change_kind, review_date, movement_note)
          values ($1,$2,$3,'og',$4,$5,$6,$7,'no_new_evidence','2026-12-09',$8)`, [oid, december, id, r.readiness, r.setting, r.observed, r.next, r.note]);
        report.push(`reviewed ${r.code} → ${r.readiness} (${december}, draft)`);
      }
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

if (process.argv[1] && process.argv[1].endsWith("restructure-07-2026-12.ts")) {
  restructure07(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
