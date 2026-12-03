/**
 * Proposed links between questions and the records that support their status (prepared 2026-12-03, TO VALIDATE):
 *  1. solutions → the questions they address (solutions were linked to issues only);
 *  2. the SOL-001 pilot → the questions it tests;
 *  3. evidence items created from the owner's own November reviews when they cite a named case:
 *     "test in progress" (status Under validation) or "demonstrated result" (status Partially resolved).
 * Nothing is invented: evidence text and sources are copied from the November review of the question.
 * Every record created here is marked review status "Submitted" so it appears in the Review queue.
 * Idempotent: a second run reuses the same records. Unknown codes are reported, never created.
 *   npx tsx scripts/seed-question-links.ts            (dry-run: report only)
 *   npx tsx scripts/seed-question-links.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const KEY = (s: string) => `links|${s}`;
const TAG = "Proposed link (2026-12-03), to validate:";

/** solution code → [question code, why] */
export const SOLUTION_LINKS: Record<string, [string, string][]> = {
  // ---- oil & gas
  "SOL-001": [["01.01", "The cargo pilot tests producer identification on a real LNG cargo."], ["01.02", "Trace & Claim gives a design for a mixed chain."],
    ["02.03", "The pilot tests onward transfer of data across the chain."], ["03.01", "The pilot links MRV attributes to cargo title (Trace & Claim)."],
    ["14.02", "The provider reports seeking validation of this specific solution."]],
  "SOL-002": [["06.02", "OGMP Level 5 relies on independent site-level quantification."], ["06.03", "OGMP 2.0 requires source-to-site reconciliation."],
    ["09.01", "OGMP Level 5 evidence is the reference in the oil and gas MRV crosswalk."], ["17.01", "OGMP plans cover non-operated assets."],
    ["17.03", "OGMP asset reporting covers non-operated interests."], ["18.01", "The OGMP reporting framework defines methods and fields."]],
  "SOL-003": [["13.01", "MARS routes and prioritises observed emission events."], ["13.02", "MARS sets out alert follow-up with operators."],
    ["13.03", "MARS follow-up observations support closure of incidents."]],
  "SOL-004": [["07.01", "The EEMDL protocol sets verifier competence requirements."], ["07.02", "The protocol specifies independence and accreditation requirements."],
    ["07.03", "The protocol specifies how a verification statement is issued."], ["09.01", "A verification and reporting protocol for the MRV crosswalk."],
    ["09.04", "Protocol for independent verification, to compare with Arts 8–9."]],
  "SOL-005": [["01.02", "Documentary traceability design for a commingled chain."], ["02.01", "Defines the documents and fields carried along the chain."],
    ["03.01", "Documentary chain of custody linked to title."]],
  "SOL-006": [["02.01", "The July recommendation's annex lists minimum fields."], ["03.02", "The recommendation sets Book & Claim conditions (origin, volume, period)."],
    ["08.01", "Minimum governance, publication and audit criteria for schemes."], ["08.02", "Assurance and publication controls in the annex."],
    ["14.03", "How authorities should consider earlier recognition."], ["19.01", "Site, origin, period and volume identifiers."],
    ["19.02", "Single-claim controls across providers."]],
  "SOL-007": [["08.03", "A marketplace design addressing environmental integrity."], ["10.01", "Defines production boundaries and intensity denominator."]],
  "SOL-008": [["06.01", "Alberta field measurements (research lead)."], ["06.03", "Norwegian offshore reconciliation (research lead)."],
    ["11.02", "Alberta alternative LDAR approval (research lead)."], ["20.01", "Alberta retrofit programme (research lead)."]],
  "SOL-009": [["03.02", "An open Book & Claim scheme with matching rules."], ["03.03", "Issuance, transfer and retirement in a registry."],
    ["19.02", "Cross-registry checks against duplicate claims."]],
  // ---- coal
  "CO-S01": [["C16.01", "WUG publishes the PKW operator report."], ["C02.01", "The filing gives shaft-level data to reproduce annual mass."]],
  "CO-S02": [["C01.01", "Mine-level records identify physical mines across datasets."], ["C15.01", "Mine-level estimates for intensity calculations."],
    ["C17.01", "Mine-level metallurgical coal dataset for steel buyers."]],
  "CO-S03": [["C02.01", "Independent airborne measurement of Upper Silesian shafts."], ["C02.03", "CoMet compares measured shaft groups with reported estimates."],
    ["C06.01", "Airborne surveys identify specific emitting mines."]],
  "CO-S04": [["C04.02", "Drainage instrumentation installed at Pniówek shaft V."]],
  "CO-S05": [["C08.01", "Ventilation-air methane treatment operated at a named Australian mine."]],
  "CO-S06": [["C09.01", "Budryk drainage gas put to useful service."]],
  "CO-S07": [["C10.01", "French operational inventory method for closed mines."], ["C10.02", "Screening method for emitting elements."]],
  "CO-S08": [["C11.03", "UK abandoned-mine methane recovery precedent."]],
  "CO-S09": [["C03.02", "Satellite estimates compared with reporting for Australian mines."], ["C03.03", "Satellite data to separate adjacent sources."],
    ["C06.01", "Satellite work identifies specific emitting mines."]],
  "CO-S10": [["C08.03", "Project cash-flow model for abatement investment."]],
};

/** pilot code → [question code, why] */
export const PILOT_LINKS: Record<string, [string, string][]> = {
  "PIL-001": [["01.01", "The pilot tests producer identification on the cargo."], ["02.03", "The pilot tests data transfer across intermediaries."], ["03.01", "The pilot tests the chain of title."]],
};

export async function seedQuestionLinks(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  const unresolved: string[] = [];
  const counts = { solution: 0, pilot: 0, evidence: 0, kept: 0 };
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const record = async (type: string, key: string): Promise<{ id: string; created: boolean }> => {
      const ex = (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0];
      if (ex) return { id: ex.id, created: false };
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,'submitted')`, [id, type, SYSTEM, key]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return { id, created: true };
    };
    const question = async (code: string) =>
      (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0]?.id;

    for (const [sol, links] of Object.entries(SOLUTION_LINKS)) {
      const s = (await c.query<{ id: string }>("select id from app.solutions where code = $1", [sol])).rows[0];
      if (!s) { unresolved.push(`solution ${sol} not found`); continue; }
      for (const [q, why] of links) {
        const qid = await question(q);
        if (!qid) { unresolved.push(`${sol}: question ${q} not found among active questions`); continue; }
        const exists = (await c.query("select 1 from app.solution_issue_links where solution_id = $1 and sub_issue_id = $2", [s.id, qid])).rowCount;
        if (exists) { counts.kept++; continue; }
        const r = await record("solution_issue_links", KEY(`sol|${sol}|${q}`));
        if (r.created) {
          await c.query("insert into app.solution_issue_links(id, solution_id, sub_issue_id, coverage, mechanism) values ($1,$2,$3,'not_assessed',$4)", [r.id, s.id, qid, `${TAG} ${why}`]);
          counts.solution++;
        } else counts.kept++;
      }
    }
    for (const [pil, links] of Object.entries(PILOT_LINKS)) {
      const p = (await c.query<{ id: string }>("select id from app.pilots where code = $1", [pil])).rows[0];
      if (!p) { unresolved.push(`pilot ${pil} not found`); continue; }
      for (const [q, why] of links) {
        const qid = await question(q);
        if (!qid) { unresolved.push(`${pil}: question ${q} not found`); continue; }
        const r = await record("pilot_questions", KEY(`pil|${pil}|${q}`));
        if (r.created) { await c.query("insert into app.pilot_questions(id, pilot_id, sub_issue_id, rationale) values ($1,$2,$3,$4)", [r.id, p.id, qid, `${TAG} ${why}`]); counts.pilot++; }
        else counts.kept++;
      }
    }
    // evidence from the owner's November reviews that cite a named case
    const obs = (await c.query<{ code: string; qid: string; readiness: string; setting: string | null; observed: string | null; sources: string | null; source_ids: string | null; workspace: string }>(
      `select s.code, s.id as qid, o.readiness, o.setting, o.observed_milestone as observed, o.sources, o.source_ids, s.workspace
       from app.observations o join app.sub_issues s on s.id = o.sub_issue_id
       where o.period = '2026-11' and o.is_current and s.active and o.readiness in ('under_validation','partially_resolved') order by s.code`)).rows;
    for (const o of obs) {
      if (!o.observed) { unresolved.push(`${o.code}: November review has no observation text; no evidence created`); continue; }
      const kind = o.readiness === "partially_resolved" ? "demonstrated_result" : "test_in_progress";
      const r = await record("evidence_items", KEY(`ev|${o.code}|2026-11`));
      if (r.created) {
        const code = (await c.query<{ c: string }>("select app.next_code('EV', 3, '-') as c")).rows[0].c;
        await c.query(`insert into app.evidence_items(id, code, workspace, claim, scope, locator, provenance, evidence_kind, limitations)
          values ($1,$2,$3,$4,$5,$6,'reported',$7,$8)`,
          [r.id, code, o.workspace, o.observed, o.setting, [o.source_ids, o.sources].filter(Boolean).join("\n") || null, kind,
            `${TAG} extracted from the November 2026 review of ${o.code} (${kind === "demonstrated_result" ? "demonstrated result in a named case" : "test in progress"}).`]);
        const l = await record("evidence_links", KEY(`evl|${o.code}|2026-11`));
        if (l.created) await c.query("insert into app.evidence_links(id, evidence_id, sub_issue_id, stance, note) values ($1,$2,$3,'supports',$4)", [l.id, r.id, o.qid, `${TAG} from the November review.`]);
        counts.evidence++;
        report.push(`evidence ${code} (${kind}) → ${o.code}`);
      } else counts.kept++;
    }
    report.unshift(`solution → question links created: ${counts.solution}; pilot → question links: ${counts.pilot}; evidence items from November reviews: ${counts.evidence}; already present (kept): ${counts.kept}`);
    await c.query(commit ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
  return { report, unresolved, committed: commit };
}

if (process.argv[1] && process.argv[1].endsWith("seed-question-links.ts")) {
  seedQuestionLinks(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.unresolved.length ? `\nNot resolved:\n${r.unresolved.join("\n")}` : "\nAll references resolved.");
    console.log(r.committed ? "\nCommitted. The new links are in Review (status Submitted)." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
