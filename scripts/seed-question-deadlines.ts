/**
 * Proposed links between each active question and the regulatory deadline by which it must be resolved
 * (prepared 2026-12-03, TO VALIDATE on the proposals screen). Deadlines are those of the agreed amendment
 * (IA-002, Council doc. ST 16229/26). Questions on obligations the amendment does not date (LDAR, venting and
 * flaring, inactive wells, EU coal-mine obligations) are left without a deadline and listed as such.
 * Idempotent; unknown codes are reported, never created. Requires seed-commission-acts.ts to have run first.
 *   npx tsx scripts/seed-question-deadlines.ts            (dry-run)
 *   npx tsx scripts/seed-question-deadlines.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const TAG = "Proposed deadline (2026-12-03), to validate:";

// why each deadline applies (shared wording, kept short)
const W: Record<string, string> = {
  "Art. 28(1)": "importers must show equivalent producer-level MRV for 2029 supply (first report 31 May 2030)",
  "Art. 28(2)": "importers report their efforts on contracts concluded before 4 Aug 2024",
  "Art. 28(3)": "the Commission act on producer-to-importer information transfer is due 31 Dec 2027",
  "Art. 28(5)": "the Commission act on sufficiently robust (equivalent) verification is due 31 Dec 2027",
  "Art. 28(6)": "the Commission act on the third-country equivalence procedure is due 31 Dec 2027",
  "Art. 29(1)": "first methane-intensity report by 5 Aug 2030",
  "Art. 29(2)": "maximum methane-intensity values apply from 5 Aug 2031",
  "Art. 12(3)(a)": "first verified site-level report of EU operated assets by 5 Feb 2029",
  "Art. 12(3)(b)": "first verified site-level report of EU non-operated assets by 5 Aug 2030",
};

/** question code → article of the deadline it must meet */
export const QUESTION_DEADLINES: Record<string, string> = {
  // ---- oil & gas
  "01.01": "Art. 28(1)", "01.02": "Art. 28(1)", "01.03": "Art. 28(1)",
  "02.01": "Art. 28(3)", "02.02": "Art. 28(3)", "02.03": "Art. 28(3)",
  "03.01": "Art. 28(3)", "03.02": "Art. 28(1)", "03.03": "Art. 28(1)",
  "04.01": "Art. 28(1)", "04.02": "Art. 28(2)", "04.03": "Art. 28(1)",
  "05.01": "Art. 29(1)", "05.02": "Art. 29(1)", "05.03": "Art. 29(1)",
  "06.01": "Art. 12(3)(a)", "06.02": "Art. 12(3)(a)", "06.03": "Art. 12(3)(a)",
  "07.01": "Art. 28(5)", "07.02": "Art. 28(5)", "07.03": "Art. 28(5)",
  "08.01": "Art. 28(1)", "08.02": "Art. 28(1)", "08.03": "Art. 28(1)",
  "09.01": "Art. 28(5)", "09.02": "Art. 28(6)", "09.04": "Art. 28(5)",
  "10.01": "Art. 29(1)", "10.02": "Art. 29(1)", "10.03": "Art. 29(2)",
  "14.01": "Art. 28(1)", "14.02": "Art. 28(5)", "14.03": "Art. 28(1)",
  "15.01": "Art. 28(6)", "15.02": "Art. 28(6)", "15.03": "Art. 28(6)",
  "16.01": "Art. 28(1)", "16.02": "Art. 28(1)", "16.03": "Art. 28(1)",
  "17.01": "Art. 12(3)(b)", "17.02": "Art. 12(3)(b)", "17.03": "Art. 12(3)(b)",
  "18.01": "Art. 29(1)", "18.02": "Art. 29(1)", "18.03": "Art. 29(1)",
  "19.01": "Art. 28(3)", "19.02": "Art. 28(1)", "19.03": "Art. 28(1)",
  "20.01": "Art. 29(2)", "20.02": "Art. 29(2)", "20.03": "Art. 29(2)",
  // ---- coal (imported coal: producer-level evidence, intensity, equivalence)
  "C01.01": "Art. 28(1)", "C01.02": "Art. 28(1)", "C01.03": "Art. 28(1)",
  "C02.01": "Art. 28(1)", "C02.02": "Art. 28(1)", "C02.03": "Art. 28(1)",
  "C03.01": "Art. 28(1)", "C03.02": "Art. 28(1)", "C03.03": "Art. 28(1)",
  "C04.01": "Art. 28(1)", "C04.02": "Art. 28(1)", "C04.03": "Art. 28(1)",
  "C05.01": "Art. 28(1)", "C05.02": "Art. 28(1)", "C05.03": "Art. 29(1)",
  "C12.01": "Art. 28(1)", "C12.02": "Art. 28(1)", "C12.03": "Art. 28(1)",
  "C13.01": "Art. 28(1)", "C13.02": "Art. 28(1)", "C13.03": "Art. 28(1)",
  "C14.01": "Art. 28(1)", "C14.02": "Art. 28(5)", "C14.03": "Art. 28(5)",
  "C15.01": "Art. 29(1)", "C15.02": "Art. 29(1)", "C15.03": "Art. 29(2)",
  "C16.03": "Art. 28(1)",
  "C17.01": "Art. 28(1)", "C17.02": "Art. 28(1)", "C17.03": "Art. 29(2)",
  "C18.01": "Art. 28(6)", "C18.02": "Art. 28(6)", "C18.03": "Art. 28(6)",
};

export async function seedQuestionDeadlines(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  const unresolved: string[] = [];
  let created = 0, kept = 0;
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const deadlines = new Map((await c.query<{ article: string; id: string }>(
      `select d.article, d.id from app.instrument_deadlines d join app.records r on r.id = d.instrument_id where r.import_key = 'acts|amendment-2026-0325'`)).rows.map((r) => [r.article, r.id]));
    if (!deadlines.size) throw new Error("No deadline found on IA-002: run scripts/seed-commission-acts.ts --commit first.");
    for (const [code, article] of Object.entries(QUESTION_DEADLINES)) {
      const q = (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0];
      const d = deadlines.get(article);
      if (!q) { unresolved.push(`question ${code} not found among active questions`); continue; }
      if (!d) { unresolved.push(`${code}: deadline ${article} not found`); continue; }
      if ((await c.query("select 1 from app.question_deadlines where sub_issue_id = $1 and deadline_id = $2", [q.id, d])).rowCount) { kept++; continue; }
      const key = `links|dl|${code}|${article}`;
      if ((await c.query("select 1 from app.records where record_type = 'question_deadlines' and import_key = $1", [key])).rowCount) { kept++; continue; } // removed on review: not re-proposed
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,'question_deadlines',$2,$2,$2,$3,'submitted')`, [id, SYSTEM, key]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      await c.query("insert into app.question_deadlines(id, sub_issue_id, deadline_id, rationale) values ($1,$2,$3,$4)", [id, q.id, d, `${TAG} ${W[article] ?? article}.`]);
      created++;
    }
    const without = (await c.query<{ code: string }>(`select s.code from app.sub_issues s where s.taxonomy_version = 'v03' and s.active
      and not exists (select 1 from app.question_deadlines l where l.sub_issue_id = s.id) order by s.workspace desc, s.code`)).rows.map((r) => r.code);
    report.push(`question → deadline links created: ${created}; already present (kept): ${kept}`);
    report.push(`questions without a deadline in the amendment (${without.length}): ${without.join(", ")}`);
    await c.query(commit ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
  return { report, unresolved, committed: commit };
}

if (process.argv[1] && process.argv[1].endsWith("seed-question-deadlines.ts")) {
  seedQuestionDeadlines(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.unresolved.length ? `\nNot resolved:\n${r.unresolved.join("\n")}` : "\nAll references resolved.");
    console.log(r.committed ? "\nCommitted. The links are on the proposals screen (status Submitted)." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
