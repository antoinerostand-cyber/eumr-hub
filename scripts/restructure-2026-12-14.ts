/**
 * Oil & gas taxonomy review of 14 Dec 2026 (decision D52, owner and experts).
 *  1. #07: 07.02 → 07.03 (verifier capacity), 07.01 → 07.02 (accreditation outside the EU), each with its own history;
 *     new 07.01 "EUMR accreditation programme";
 *  2. removed: 08.03, 09.04, 10.02, 10.03, 11.03, 12.03, 18.02, 18.03 and the whole issue #20 (data purged, record
 *     envelopes archived; listed in app.removed_questions / app.removed_issues so a re-import does not bring them back);
 *  3. new 09.03 "Establish criteria for accreditation by non-European NABs";
 *  4. new titles for issues #08, #09, #13, #14 and 17 questions (records marked edited on the platform);
 *  5. 13.01 and 13.02 change meaning: the alert-handling evidence of D51 (Sensirion/TotalEnergies) moves to 13.03 and the
 *     D51 December review of 13.02 is withdrawn (13.02 shows its November status again);
 *     the Cheniere / ERM CVS evidence (D51) of the removed 09.04 moves to the new 09.03 (Submitted link);
 *  6. 10.01 linked (approved) to the Art. 29(4) delegated act on the intensity methodology (due 5 Aug 2027);
 *  7. December 2026 (draft) statuses set by the owner: 06.01 and 11.01 Partially resolved; 06.02, 11.02 and 12.02 Under
 *     validation; the new 07.01 and 09.03 Open. An existing December review is completed, not replaced.
 * Idempotent.
 *   npx tsx scripts/restructure-2026-12-14.ts            (dry-run)
 *   npx tsx scripts/restructure-2026-12-14.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";
import { purge } from "./remove-issues-2026-12";
import { MARKER as D51_MARKER } from "./industry-2026-12";
import { stripIssueCodes } from "../src/importer/removed";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
export const DECIDED = "2026-12-14";
export const MARKER = "[Taxonomy review, 14 Dec 2026]";
const WHO = "owner and experts, 14 Dec 2026";

export const ISSUE_TITLES: [string, string][] = [
  ["08", "Recognition of alternative MRVs"],
  ["09", "Independent verification equivalence"],
  ["13", "Emission reduction management system"],
  ["14", "Recognition of EUMR compliance methods"],
];
/** titles after renumbering (codes are the new ones) */
export const TITLES: [string, string][] = [
  ["06.01", "Source-level measurement"],
  ["06.02", "Site-level measurement"],
  ["08.01", "Minimum rules an alternative MRV approach must meet"],
  ["08.02", "Independent audit of an alternative approach"],
  ["09.01", "Recognition of the EEMDL verification protocol and of OGMP guidance for reconciliation"],
  ["09.02", "Assess usability of ISO and other verification protocols"],
  ["10.01", "Methane intensity calculation methodology (delegated act due August 2027)"],
  ["11.01", "Meet the leak detection and repair (LDAR) requirements, including CEN and ISO standards"],
  ["11.02", "Performance evaluation and qualification of alternative LDAR methods"],
  ["12.01", "Implement CEN and ISO venting and flaring standards"],
  ["12.02", "Technologies for methane destruction"],
  ["13.01", "Define a methane emission reduction management system"],
  ["13.02", "Relevant metrics and comparison with ACER reports"],
  ["14.02", "Written authority recognition of a compliance method"],
  ["18.01", "Implement CEN and ISO standards"],
];
export const NEW_QUESTIONS: [string, string, string][] = [ // code, title, issue
  ["07.01", "EUMR accreditation programme", "07"],
  ["09.03", "Establish criteria for accreditation by non-European NABs", "09"],
];
export const REMOVED: string[] = ["08.03", "09.04", "10.02", "10.03", "11.03", "12.03", "18.02", "18.03"];
export const REMOVED_ISSUE = { code: "20", reason: "Removed by the owner and experts (taxonomy review, 14 Dec 2026)." };

/** December 2026 statuses decided by the owner */
export const STATUSES: [string, string, string][] = [
  ["06.01", "partially_resolved", "Source-level measurement"],
  ["06.02", "under_validation", "Site-level measurement"],
  ["11.01", "partially_resolved", "LDAR requirements incl. CEN and ISO standards"],
  ["11.02", "under_validation", "Qualification of alternative LDAR methods"],
  ["12.02", "under_validation", "Methane destruction technologies"],
  ["07.01", "open", "EUMR accreditation programme"],
  ["09.03", "open", "Accreditation criteria for non-European NABs"],
];
const SENSIRION_KEY = "ind2026|source|og|sensirion-totalenergies-scaling";
const CLEAN_KEY = "ind2026|source|og|clean-annual-report-2026-27";

export async function restructure20261214(connectionString: string, commit: boolean, december = "2026-12", check?: (c: Client) => Promise<void>) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const record = async (type: string, key: string | null, status = "draft") => {
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`, [id, type, SYSTEM, key, status]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return id;
    };
    const q = async (code: string, version = "v03") =>
      (await c.query<{ id: string; title: string; parent_issue_id: string; lead_community_id: string | null }>(
        "select id, title, parent_issue_id, lead_community_id from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = $2", [code, version])).rows[0];
    const edited = (id: string) => c.query("update app.records set locally_modified = true where id = $1", [id]);
    const newQ = new Set(NEW_QUESTIONS.map(([code]) => code));

    // 1. #07 renumbering and new 07.01
    if (await q("07.03")) report.push("kept    #07 numbering (already applied)");
    else {
      const a = await q("07.01"), b = await q("07.02");
      if (!a || !b) throw new Error("#07: expected 07.01 and 07.02.");
      await c.query("update app.sub_issues set code = '07.03' where id = $1", [b.id]);
      await c.query("update app.sub_issues set code = '07.02' where id = $1", [a.id]);
      await edited(a.id); await edited(b.id);
      report.push(`renumbered 07.02 → 07.03 (${b.title}); 07.01 → 07.02 (${a.title})`);
    }

    // 2. removals (questions, then issue #20)
    for (const code of REMOVED) {
      const v3 = await q(code);
      const legacy = v3 ? (await c.query<{ id: string; code: string }>(
        `select s.id, s.code from app.sub_issue_lineage l join app.sub_issues s on s.id = l.legacy_sub_issue_id where l.active_sub_issue_id = $1`, [v3.id])).rows : [];
      await c.query(`insert into app.removed_questions(workspace, code, legacy_codes, title, reason, covered_by, removed_on, applied_at)
        values ('og', $1, $2, $3, $4, '—', $5, now()) on conflict (workspace, code) do nothing`,
        [code, legacy.map((l) => l.code), v3?.title ?? code, `Removed by the ${WHO}.`, DECIDED]);
      if (!v3) { report.push(`kept    ${code} (already removed)`); continue; }
      await purge(c, [v3.id, ...legacy.map((l) => l.id)], [], report);
      report.push(`removed question ${code} (${v3.title})${legacy.length ? ` and legacy ${legacy.map((l) => l.code).join(", ")}` : ""}`);
    }
    const i20 = (await c.query<{ id: string; title: string }>("select id, title from app.issues where workspace = 'og' and code = $1", [REMOVED_ISSUE.code])).rows[0];
    await c.query(`insert into app.removed_issues(workspace, code, title, reason, covered_by, removed_on) values ('og', $1, $2, $3, '—', $4) on conflict (workspace, code) do nothing`,
      [REMOVED_ISSUE.code, i20?.title ?? REMOVED_ISSUE.code, REMOVED_ISSUE.reason, DECIDED]);
    if (i20) {
      const qs = (await c.query<{ id: string }>("select id from app.sub_issues where parent_issue_id = $1", [i20.id])).rows.map((r) => r.id);
      await purge(c, qs, [i20.id], report);
      for (const o of (await c.query<{ id: string; issue_ids_raw: string }>("select id, issue_ids_raw from app.organisations where workspace = 'og' and issue_ids_raw is not null")).rows) {
        const v = stripIssueCodes(o.issue_ids_raw, new Set([REMOVED_ISSUE.code]));
        if (v !== o.issue_ids_raw) await c.query("update app.organisations set issue_ids_raw = $2 where id = $1", [o.id, v]);
      }
      report.push(`removed issue ${REMOVED_ISSUE.code} (${i20.title}, ${qs.length} questions)`);
    } else report.push(`kept    issue ${REMOVED_ISSUE.code} (already removed)`);

    // 3. new questions
    for (const [code, title, issue] of NEW_QUESTIONS) {
      if (await q(code)) continue;
      const parent = (await c.query<{ id: string; lead_community_id: string }>("select id, lead_community_id from app.issues where workspace = 'og' and code = $1", [issue])).rows[0];
      if (!parent) throw new Error(`Issue ${issue} not found.`);
      const id = await record("sub_issues", null);
      await c.query("insert into app.sub_issues(id, code, parent_issue_id, lead_community_id, title, taxonomy_version, active) values ($1,$2,$3,$4,$5,'v03',true)",
        [id, code, parent.id, parent.lead_community_id, title]);
      await edited(id);
      report.push(`created question ${code} ${title}`);
    }

    // 4. titles
    for (const [code, title] of ISSUE_TITLES) {
      const r = await c.query<{ id: string }>("update app.issues set title = $2 where workspace = 'og' and code = $1 and title <> $2 returning id", [code, title]);
      if (r.rowCount) { await edited(r.rows[0].id); report.push(`renamed issue ${code} → ${title}`); }
    }
    for (const [code, title] of TITLES) {
      const r = await c.query<{ id: string }>("update app.sub_issues set title = $2 where workspace = 'og' and code = $1 and taxonomy_version = 'v03' and active and title <> $2 returning id", [code, title]);
      if (r.rowCount) { await edited(r.rows[0].id); report.push(`retitled ${code} → ${title}`); }
    }

    // 5. D51 alert-handling evidence: 13.01 / 13.02 → 13.03
    const sens = (await c.query<{ id: string }>("select id from app.records where record_type = 'sources' and import_key = $1", [SENSIRION_KEY])).rows[0]?.id;
    const [q1301, q1302, q1303] = [await q("13.01"), await q("13.02"), await q("13.03")];
    if (sens && q1303) {
      for (const from of [q1301, q1302]) {
        if (!from) continue;
        const l = (await c.query<{ id: string }>("select id from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [from.id, sens])).rows[0];
        if (!l) continue;
        await c.query("delete from app.sub_issue_sources where id = $1", [l.id]);
        await c.query("update app.records set archived = true, review_status = 'rejected' where id = $1", [l.id]);
        report.push(`unlinked Sensirion/TotalEnergies from ${from.id === q1301?.id ? "13.01" : "13.02"} (question changed meaning)`);
      }
      const key = "ind2026|link|og|13.03|sensirion-totalenergies-scaling";
      if (!(await c.query("select 1 from app.records where import_key = $1", [key])).rowCount && !(await c.query("select 1 from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [q1303.id, sens])).rowCount) {
        const id = await record("sub_issue_sources", key, "submitted");
        await c.query("insert into app.sub_issue_sources(id, sub_issue_id, source_id, context) values ($1,$2,$3,$4)", [id, q1303.id, sens,
          `Proposed link (${DECIDED}), to validate: operations and HSE teams detect, prioritise and repair emission events from continuous-monitoring data (supplier statement); no verified closure or recurrence figures. Moved from 13.01/13.02 (D52).`]);
        report.push("linked  13.03 ← Sensirion/TotalEnergies (moved from 13.01/13.02)");
      }
    }
    if (q1302) {
      const o = (await c.query<{ id: string; observed_milestone: string | null; movement_note: string | null; readiness: string }>(
        "select id, observed_milestone, movement_note, readiness from app.observations where period = $1 and sub_issue_id = $2 and is_current", [december, q1302.id])).rows[0];
      if (o && (o.observed_milestone ?? "").startsWith(D51_MARKER)) {
        await c.query("delete from app.observations where id = $1", [o.id]);
        await c.query("update app.records set archived = true where id = $1", [o.id]);
        report.push(`withdrew the D51 ${december} review of 13.02 (it shows its previous status again)`);
      } else if (o && (o.observed_milestone ?? "").includes(D51_MARKER)) {
        const strip = (t: string | null) => (t ?? "").split("\n").filter((l) => !l.startsWith(D51_MARKER)).join("\n") || null;
        const raised = /\] (\w+) → under_validation \(owner decision/.exec(o.movement_note ?? "");
        await c.query("update app.observations set observed_milestone = $2, movement_note = $3, readiness = $4 where id = $1",
          [o.id, strip(o.observed_milestone), strip(o.movement_note), raised ? raised[1] : o.readiness]);
        report.push(`removed the D51 text from the ${december} review of 13.02`);
      }
    }
    const q13 = await q("13.03");
    if (q13) {
      const o = (await c.query<{ id: string; observed_milestone: string | null }>("select id, observed_milestone from app.observations where period = $1 and sub_issue_id = $2 and is_current", [december, q13.id])).rows[0];
      const text = `${MARKER} Moved from 13.02 (question changed meaning): TotalEnergies (with Sensirion) embeds continuous-monitoring data in site integrity management, LDAR planning and operations; operations and HSE teams prioritise and repair events. No verified closure or recurrence figures.`;
      if (o && !(o.observed_milestone ?? "").includes(MARKER)) {
        await c.query("update app.observations set observed_milestone = $2 where id = $1", [o.id, `${o.observed_milestone ? `${o.observed_milestone}\n` : ""}${text}`]);
        report.push(`completed ${december} review of 13.03 (alert-handling evidence)`);
      }
    }

    // 5b. Cheniere / ERM CVS evidence (D51, was on the removed 09.04) → new 09.03 (owner decision)
    const clean = (await c.query<{ id: string; code: string }>("select s.id, s.code from app.sources s join app.records r on r.id = s.id where r.import_key = $1", [CLEAN_KEY])).rows[0];
    const q0903 = await q("09.03");
    if (clean && q0903) {
      const key = "d52|link|og|09.03|clean-annual-report-2026-27";
      if (!(await c.query("select 1 from app.records where import_key = $1", [key])).rowCount && !(await c.query("select 1 from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [q0903.id, clean.id])).rowCount) {
        const id = await record("sub_issue_sources", key, "submitted");
        await c.query("insert into app.sub_issue_sources(id, sub_issue_id, source_id, context) values ($1,$2,$3,$4)", [id, q0903.id, clean.id,
          `Proposed link (${DECIDED}), to validate: named non-EU verification — ERM CVS limited assurance (ISAE 3000) on Cheniere's Level 5 inventory, technical validation by UT Austin; the operator names limited verification expertise and standards. Moved from 09.04 (removed, D52).`]);
        report.push(`linked  09.03 ← ${clean.code} (Cheniere / ERM CVS, moved from 09.04)`);
      }
      // a 09.03 review recorded by an earlier run gets the evidence once
      const o = (await c.query<{ id: string; observed_milestone: string | null }>("select id, observed_milestone from app.observations where period = $1 and sub_issue_id = $2 and is_current", [december, q0903.id])).rows[0];
      if (o && !(o.observed_milestone ?? "").includes("ERM CVS")) {
        await c.query("update app.observations set observed_milestone = $2 where id = $1", [o.id,
          `${o.observed_milestone ? `${o.observed_milestone}\n` : ""}${MARKER} First evidence (${clean.code}): ERM CVS limited assurance (ISAE 3000) on Cheniere's Level 5 inventory — a non-EU verifier at work; accreditation criteria for non-European NABs not yet established.`]);
        report.push(`completed ${december} review of 09.03 (Cheniere / ERM CVS evidence)`);
      }
    }

    // 6. 10.01 → Art. 29(4) delegated act (approved: owner decision)
    const q1001 = await q("10.01");
    const d294 = (await c.query<{ id: string }>("select d.id from app.instrument_deadlines d join app.records r on r.id = d.id where r.import_key = 'acts|reg-2024-1787|deadline|Art. 29(4)'")).rows[0];
    if (q1001 && d294) {
      let l = (await c.query<{ id: string }>("select id from app.question_deadlines where sub_issue_id = $1 and deadline_id = $2", [q1001.id, d294.id])).rows[0]?.id;
      if (!l) {
        l = await record("question_deadlines", "d52|deadline|10.01|Art. 29(4)", "approved_workspace");
        await c.query("insert into app.question_deadlines(id, sub_issue_id, deadline_id, rationale) values ($1,$2,$3,$4)", [l, q1001.id, d294.id,
          `Owner decision (${DECIDED}): the methane-intensity methodology is set by the Commission delegated act, due 5 Aug 2027 (Art. 29(4)).`]);
        report.push("linked  10.01 → Art. 29(4) delegated act (5 Aug 2027), approved");
      } else if ((await c.query("update app.records set review_status = 'approved_workspace' where id = $1 and review_status <> 'approved_workspace'", [l])).rowCount) {
        report.push("approved 10.01 → Art. 29(4) delegated act (5 Aug 2027)");
      }
    } else report.push("MISSING 10.01 or the Art. 29(4) deadline: link not recorded");

    // 7. December statuses
    const month = (await c.query<{ status: string }>("select status from app.review_months where workspace = 'og' and period = $1", [december])).rows[0];
    if (month?.status === "closed") throw new Error(`${december} is already closed: record dated corrections in the app instead.`);
    if (!month) {
      await c.query("insert into app.review_months(workspace, period, status, note) values ('og', $1, 'draft', $2)", [december, "Opened for the December review (taxonomy review, D52)."]);
      report.push(`opened  ${december} (draft)`);
    }
    for (const [code, readiness, setting] of STATUSES) {
      const qq = await q(code);
      if (!qq) { report.push(`MISSING question ${code}`); continue; }
      const o = (await c.query<{ id: string; readiness: string | null; movement_note: string | null }>(
        "select id, readiness, movement_note from app.observations where period = $1 and sub_issue_id = $2 and is_current", [december, qq.id])).rows[0];
      if (o) {
        if ((o.movement_note ?? "").includes(MARKER)) continue;
        const note = `${MARKER} ${o.readiness === readiness ? `Status confirmed (${readiness})` : `${o.readiness} → ${readiness}`} (${WHO}).`;
        await c.query("update app.observations set readiness = $2, movement_note = $3 where id = $1", [o.id, readiness, `${o.movement_note ? `${o.movement_note}\n` : ""}${note}`]);
        await edited(o.id);
        report.push(`set     ${code} → ${readiness} (${december} review completed${o.readiness === readiness ? ", unchanged" : `, was ${o.readiness}`})`);
        continue;
      }
      const prev = (await c.query<{ readiness: string }>("select readiness from app.observations where sub_issue_id = $1 and period < $2 and is_current and readiness is not null order by period desc limit 1", [qq.id, december])).rows[0]?.readiness;
      const id = await record("observations", null);
      await c.query(`insert into app.observations(id, period, sub_issue_id, workspace, readiness, setting, observed_milestone, change_kind, review_date, movement_note)
        values ($1,$2,$3,'og',$4,$5,$6,'editorial',$7,$8)`, [id, december, qq.id, readiness, setting,
        code === "09.03" && clean ? `${MARKER} New question. First evidence (${clean.code}): ERM CVS limited assurance (ISAE 3000) on Cheniere's Level 5 inventory — a non-EU verifier at work; accreditation criteria for non-European NABs not yet established.`
          : newQ.has(code) ? `${MARKER} New question.` : `${MARKER} Status set in the taxonomy review.`, DECIDED,
        `${MARKER} ${newQ.has(code) ? `New question, starts ${readiness}` : `${prev ?? "not assessed"} → ${readiness}`} (${WHO}).`]);
      report.push(`set     ${code} → ${readiness} (${december} review created${prev ? `, was ${prev}` : ""})`);
    }

    if (check) await check(c);
    await c.query(commit ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
  return { report, committed: commit };
}

if (process.argv[1] && process.argv[1].endsWith("restructure-2026-12-14.ts")) {
  restructure20261214(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted. Check Monthly review → 2026-12 and the question pages." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
