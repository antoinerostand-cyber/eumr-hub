/**
 * Update of 7 Dec 2026 after the OIES Energy Comment "Postponing EU Methane Requirements: What Would It Take to Make
 * the Regulation Work?" (Olczak, Stern, Ason, Piebalgs, December 2026). Owner-approved changes:
 *  1. the paper as a source (oil & gas workspace);
 *  2. deadlines of the Regulation in force that the amendment leaves unchanged (OIES table 4): Commission delegated act
 *     on the methane-intensity methodology (Art. 29(4), 5 Aug 2027), importers' Annex IX report (Art. 27(1), 31 May 2027),
 *     and the undated delegated act on maximum methane-intensity values (Art. 29(6));
 *  3. previous dates of the amended deadlines, as given by OIES (Art. 12(3)(a)/(b), Art. 28(1));
 *  4. proposed question → deadline links (status Submitted, validated on the proposals screen);
 *  5. owner-validated wording added to the assessment of 06.02, 11.02 and 10.03, with R40 as a source (no status change).
 * Idempotent. Requires seed-commission-acts.ts and seed-question-deadlines.ts to have run.
 *   npx tsx scripts/seed-update-2026-12-oies.ts            (dry-run)
 *   npx tsx scripts/seed-update-2026-12-oies.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const TAG = "Proposed deadline (2026-12-07), to validate:";
const OIES = "OIES Energy Comment, Dec 2026 (table 4)";

const NEW_DEADLINES = [
  { article: "Art. 29(4)", short: "Commission delegated act: intensity methodology", party: "commission", date: "2027-08-05" as string | null,
    obligation: "Commission: delegated act setting the methodology for calculating methane intensity.",
    note: `Date unchanged by the amendment, as given in the ${OIES}; not checked against the Regulation text.` },
  { article: "Art. 27(1)", short: "Importers: Annex IX report", party: "importers", date: "2027-05-31" as string | null, recurrence: "then every year by 31 May",
    obligation: "Importers: annual report of the information in Annex IX to the competent authority (in force since 5 May 2025; the next report is shown).",
    note: `Unchanged by the amendment (3rd report due 31 May 2027), ${OIES}.` },
  { article: "Art. 29(6)", short: "Commission delegated act: maximum intensity values", party: "commission", date: null as string | null,
    obligation: "Commission: delegated act setting the maximum methane-intensity values.",
    note: `No date specified (${OIES}). Not used by the back-planning.` },
];
const PREVIOUS = [
  { article: "Art. 12(3)(a)", previous: "2027-02-05", note: `Previous date as given in the ${OIES}.` },
  { article: "Art. 12(3)(b)", previous: "2028-08-05", note: `Previous date as given in the ${OIES}.` },
  { article: "Art. 28(1)", previous: "2028-05-31", wrong: "2027-01-01",
    note: `The first report covers supply in calendar year 2029. Before the amendment: obligation from 1 Jan 2027, first report by 31 May 2028 (${OIES}).` },
];
export const OIES_LINKS: [string, string, string][] = [
  ["05.01", "Art. 29(4)", "volume and intensity allocation depends on the Commission's intensity methodology, due 5 Aug 2027"],
  ["05.02", "Art. 29(4)", "treatment of residual and unknown origin depends on the intensity methodology, due 5 Aug 2027"],
  ["05.03", "Art. 29(4)", "portfolio aggregation depends on the intensity methodology, due 5 Aug 2027"],
  ["10.01", "Art. 29(4)", "system boundaries and denominator are set by the intensity methodology, due 5 Aug 2027"],
  ["10.02", "Art. 29(4)", "reporting period and annualisation are set by the intensity methodology, due 5 Aug 2027"],
  ["C15.01", "Art. 29(4)", "numerator, denominator and boundary are set by the intensity methodology, due 5 Aug 2027"],
  ["C15.02", "Art. 29(4)", "how a blend inherits intensity depends on the intensity methodology, due 5 Aug 2027"],
  ["C13.01", "Art. 27(1)", "the Annex IX report for coal is already due every year; next report 31 May 2027"],
];

const OIES_NOTE = "OIES, Dec 2026 (R40):";
export const OIES_WORDING: [string, string][] = [
  ["06.02", "The agreed text accepts continuous site-level monitoring that meets the performance requirements as site-level measurement under Art. 12(3); OGMP 2.0 considers it insufficient as a single technology. The Art. 12 route is an alternative to OGMP Level 5."],
  ["11.02", "The agreed text accepts continuous site-level monitoring that meets the performance requirements as site-level measurement under Art. 12(3); OGMP 2.0 considers it insufficient as a single technology. The Art. 12 route is an alternative to OGMP Level 5."],
  ["10.03", "The Regulation does not require independent verification of methane-intensity figures. Open question: will competent authorities and buyers accept self-reported figures?"],
];

export async function seedUpdateOies(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  const unresolved: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const record = async (type: string, key: string, status = "draft"): Promise<{ id: string; created: boolean }> => {
      const ex = (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0];
      if (ex) return { id: ex.id, created: false };
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`, [id, type, SYSTEM, key, status]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return { id, created: true };
    };

    // 1. source
    const s = await record("sources", "acts|source|oies-postponing-2026-12");
    if (s.created) {
      const code = (await c.query<{ c: string }>("select app.next_code('R', 2, '') as c")).rows[0].c;
      // fields in the workbook format, so that an export → re-import round trip leaves the record unchanged (no URL recorded:
      // the paper was supplied by the project owner, so it is flagged non-public like any source without a URL)
      await c.query(`insert into app.sources(id, code, workspace, title, authors_publisher, source_type, edition_text, publication_date, publication_date_precision, reference_note, is_public_source, limitations)
        values ($1,$2,'og',$3,$4,'Research commentary','December 2026','2026-12-01','month',$5,false,$6)`,
        [s.id, code, "Postponing EU Methane Requirements: What Would It Take to Make the Regulation Work?",
          "Oxford Institute for Energy Studies — M. Olczak, J. Stern, A. Ason (OIES), A. Piebalgs (EUI)",
          "OIES Energy Comment, December 2026 (PDF supplied by the project owner)",
          "Analysis of the compromise text endorsed by Coreper on 20 Nov 2026; the Official Journal text may differ. Commentary: does not by itself change a question's status."]);
      report.push(`created source ${code} (OIES Energy Comment, Dec 2026)`);
    } else report.push("kept    OIES source (already present)");

    // 2. deadlines of the Regulation in force (IA-001)
    const ia1 = (await c.query<{ id: string }>("select id from app.records where import_key = 'acts|reg-2024-1787'")).rows[0]?.id;
    if (!ia1) throw new Error("IA-001 not found: run scripts/seed-commission-acts.ts --commit first.");
    for (const d of NEW_DEADLINES) {
      const r = await record("instrument_deadlines", `acts|reg-2024-1787|deadline|${d.article}`);
      if (!r.created) { report.push(`kept    deadline ${d.article}`); continue; }
      await c.query(`insert into app.instrument_deadlines(id, instrument_id, article, short_title, obligation, obligated_party, deadline_date, recurrence, legal_status, note)
        values ($1,$2,$3,$4,$5,$6,$7,$8,'in_force',$9)`, [r.id, ia1, d.article, d.short, d.obligation, d.party, d.date, (d as { recurrence?: string }).recurrence ?? null, d.note]);
      report.push(`created deadline ${d.article} ${d.date ?? "(undated)"} on IA-001`);
    }

    // 3. previous dates of the amended deadlines
    for (const p of PREVIOUS) {
      const r = await c.query(`update app.instrument_deadlines d set previous_date = $2, note = $3
        from app.records ins where ins.id = d.instrument_id and ins.import_key = 'acts|amendment-2026-0325' and d.article = $1
          and (d.previous_date is null or d.previous_date = $4::date)`, [p.article, p.previous, p.note, p.wrong ?? null]);
      report.push(r.rowCount ? `updated previous date of ${p.article} → ${p.previous}` : `kept    previous date of ${p.article}`);
    }

    // 4. proposed question → deadline links
    let created = 0;
    for (const [code, article, why] of OIES_LINKS) {
      const q = (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0];
      const d = (await c.query<{ id: string }>(`select d.id from app.instrument_deadlines d join app.records r on r.id = d.instrument_id
        where r.import_key = 'acts|reg-2024-1787' and d.article = $1`, [article])).rows[0];
      if (!q || !d) { unresolved.push(`${code} → ${article}: ${!q ? "question" : "deadline"} not found`); continue; }
      if ((await c.query("select 1 from app.question_deadlines where sub_issue_id = $1 and deadline_id = $2", [q.id, d.id])).rowCount) continue;
      const key = `links|dl|${code}|${article}`;
      if ((await c.query("select 1 from app.records where record_type = 'question_deadlines' and import_key = $1", [key])).rowCount) continue; // removed on review
      const l = await record("question_deadlines", key, "submitted");
      await c.query("insert into app.question_deadlines(id, sub_issue_id, deadline_id, rationale) values ($1,$2,$3,$4)", [l.id, q.id, d.id, `${TAG} ${why}.`]);
      created++;
    }
    report.push(`question → deadline links proposed: ${created}`);

    // 5. owner-validated wording (appended once; the record is marked as edited in the platform so a workbook import keeps it)
    const src = (await c.query<{ id: string; code: string }>("select s.id, s.code from app.sources s join app.records r on r.id = s.id where r.import_key = 'acts|source|oies-postponing-2026-12'")).rows[0];
    for (const [code, text] of OIES_WORDING) {
      const q = (await c.query<{ id: string; assessment_text: string | null }>("select id, assessment_text from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0];
      if (!q) { unresolved.push(`${code}: question not found`); continue; }
      if (!(q.assessment_text ?? "").includes(OIES_NOTE)) {
        await c.query("update app.sub_issues set assessment_text = $2 where id = $1", [q.id, [q.assessment_text, `${OIES_NOTE} ${text}`].filter(Boolean).join("\n\n")]);
        await c.query("update app.records set locally_modified = true where id = $1", [q.id]);
        report.push(`added   OIES wording to ${code}`);
      } else report.push(`kept    OIES wording of ${code}`);
      if (src && !(await c.query("select 1 from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [q.id, src.id])).rowCount) {
        const l = await record("sub_issue_sources", `acts|oies|${code}|src`);
        if (l.created) await c.query("insert into app.sub_issue_sources(id, sub_issue_id, source_id, context) values ($1,$2,$3,'OIES Energy Comment, Dec 2026')", [l.id, q.id, src.id]);
      }
    }
    await c.query(commit ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
  return { report, unresolved, committed: commit };
}

if (process.argv[1] && process.argv[1].endsWith("seed-update-2026-12-oies.ts")) {
  seedUpdateOies(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.unresolved.length ? `\nNot resolved:\n${r.unresolved.join("\n")}` : "\nAll references resolved.");
    console.log(r.committed ? "\nCommitted. New links are on the proposals screen (status Submitted)." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
