/**
 * December 2026 review, first input: the OGMP 2.0 reconciliation guidance (owner and experts, 9 Dec 2026, decision D42).
 * The written guidance is treated as a regulatory-relevant event: a first written method that operators can apply (an MVP).
 *  1. sources: OGMP 2.0 Uncertainty & Reconciliation Guidance (SG approved) and IMEO Level 5 Verification Guidance (17 Nov 2026);
 *  2. solution SOL-002 assessed (description, applicability, limitations incl. the gaps with the EU Regulation, maturity,
 *     regulatory status) and proposed links to further questions (status Submitted);
 *  3. opens December 2026 as a DRAFT month if needed and records draft reviews for the questions the guidance informs.
 *     November is not touched. Reviews stay editable in Monthly review until the month is closed.
 * Idempotent: an existing December review of a question is never overwritten.
 *   npx tsx scripts/review-2026-12-ogmp.ts            (dry-run)
 *   npx tsx scripts/review-2026-12-ogmp.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const REVIEW_DATE = "2026-12-09";
const TAG = "Proposed link (2026-12-09), to validate:";
const OGMP = "https://www.ogmpartnership.org/sites/default/files";
export const UR_URL = `${OGMP}/2025-04/OGMP-2.0-UR-Guidance-document-SG-approved%20%281%29.pdf`;
export const VERIF_URL = `${OGMP}/resources/2026-11/Oil%20and%20Gas%20Methane%20Partnership%202.0%20OGMP%202.0%20Level%205%20Verification%20Guidance.pdf`;

const SOURCES = [
  { key: "acts|source|ogmp-ur-guidance", title: "OGMP 2.0 Guidance document: Reconciliation and Uncertainty (U&R) in methane emissions estimates",
    publisher: "UNEP — Oil and Gas Methane Partnership 2.0 (Steering Group approved)", type: "Technical guidance", edition: "March 2022", date: "2022-03-01", precision: "month", uri: UR_URL,
    limitations: "Not prescriptive; sampling and reconciliation left to operator judgement. Level 4 measurement only for material sources (at least 70% of each asset's emissions). Dated 2022 (final draft for the Steering Committee, 28 Mar 2022)." },
  { key: "acts|source|ogmp-l5-verification", title: "OGMP 2.0 Level 5 Verification Guidance (Rev00)",
    publisher: "UNEP International Methane Emissions Observatory (IMEO)", type: "Technical guidance", edition: "17 November 2026", date: "2026-11-17", precision: "day", uri: VERIF_URL,
    limitations: "Technical conformance checklist for third-party verifiers; excludes verifier competence and accreditation (ISO 17029, 14064-3, 14065). Appendix 3 lists the main gaps between OGMP 2.0 Level 5 and Art. 12 of Regulation (EU) 2024/1787 (non-exhaustive)." },
];

const SOL = {
  description: "UNEP/IMEO OGMP 2.0 method to build a source-level (Level 4) inventory, compare it with independent site-level measurements over the same scope and period, and report a reconciled Level 5 estimate with its uncertainty. Three outcomes: Pathway 1 (reasonable agreement), Pathway 2 (discrepancy explained and integrated, with an action plan), Pathway 3 (unresolved; asset stays at Level 4). Documented in the U&R Guidance, the training document Understanding Reconciliation and Level 5 Reporting (Oct 2026) and the IMEO Level 5 Verification Guidance (Nov 2026), which gives third-party verifiers a conformance checklist under limited or reasonable assurance.",
  applicability: "Oil and gas operators reporting under OGMP 2.0, upstream and midstream (interim approach downstream). Two reporting years of Level 5 reviewed by the OGMP 2.0 team.",
  limitations: "Gaps with Regulation (EU) 2024/1787 listed by IMEO (Level 5 Verification Guidance, Appendix 3): (1) Level 4 measurement required only for material sources (at least 70% of an asset's emissions), whereas Art. 12(2) covers source-level emissions; (2) transmission systems and distribution grids can reach Level 5 without site-level measurement or reconciliation, whereas Art. 12(3) requires site-level measurement; (3) asset definitions may differ; (4) Art. 12(5) refers to the OGMP technical guidance approved by 4 Aug 2024, not to later documents (2026 transmission, flare and LNG shipping guidance). The agreed amendment text considers OGMP 2.0 insufficient as a single technology (OIES, R40). Case studies are available to members only.",
  gap: "Reproduce one reconciliation from raw inputs (verifier recalculation under reasonable assurance) and obtain a competent authority's position on the Appendix 3 gaps.",
  maturity: "m4", regulatory_status: "non_binding_guidance",
};
const NEW_LINKS: [string, string, string][] = [
  ["06.01", "partial", "Level 4 inventory method: materiality (at least 70% of emissions at Level 4) and measurement-based source quantification."],
  ["09.04", "partial", "Level 5 Verification Guidance: technical checklist for third-party verifiers; accreditation and competence excluded."],
  ["07.03", "partial", "Level 5 Verification Guidance: binary verification outcome and statement wording under limited or reasonable assurance."],
];

type Review = { code: string; readiness: string; setting: string; observed: string; next: string; note: string; src: string[]; event: string };
export const DECEMBER: Review[] = [
  { code: "06.03", readiness: "partially_resolved", setting: "OGMP 2.0 Level 5", event: "2026-11-17", src: ["R10", "R41", "R42"],
    observed: "A written reconciliation method is available and applied: U&R Guidance (L4 vs independent site-level measurement, uncertainty at 95%), Pathways 1–3 and the eight documents to submit (Oct 2026), and a third-party verification checklist for Level 5 (17 Nov 2026). The OGMP 2.0 team has reviewed Level 5 reconciliations for two reporting years.",
    next: "Reproduce one reconciliation from raw inputs (verifier recalculation under reasonable assurance); confirm acceptance under Art. 12(3), including assets that reach Level 5 without site-level measurement (transmission, distribution).",
    note: "Under validation → Partially resolved: the experts treat the written guidance as an MVP operators can apply; the use case is OGMP members' assets. Regulatory acceptance under Art. 12 not yet established." },
  { code: "09.01", readiness: "under_validation", setting: "OGMP 2.0 Level 5 vs EU MR Art. 12", event: "2026-11-17", src: ["R42"],
    observed: "IMEO published a first written list of gaps between OGMP 2.0 Level 5 and Art. 12 of the Regulation (materiality, asset definition, site-level exemptions, version of the technical guidance referred to in Art. 12(5)).",
    next: "Extend the gap list to the producer-level requirements and apply it to one verified producer dossier.",
    note: "Candidate solutions → Under validation: the crosswalk has started in an official written document (non-exhaustive, Art. 12 only)." },
  { code: "09.04", readiness: "candidate_solutions", setting: "OGMP 2.0 Level 5 verification", event: "2026-11-17", src: ["R42"],
    observed: "IMEO Level 5 Verification Guidance gives verifiers a technical conformance checklist under limited or reasonable assurance, relying on ISO 17029 and ISO 14064-3; it excludes verifier competence and accreditation.",
    next: "For one named producer report, check the third-country verifier's accreditation, independence and scope against Arts 8–9.",
    note: "First assessment of this question (new in November)." },
  { code: "06.01", readiness: "under_validation", setting: "OGMP 2.0 Level 4", event: "2026-11-17", src: ["R10", "R41", "R42"],
    observed: "Written Level 4 method: materiality assessment per asset, measurement-based quantification of material sources (at least 70% of emissions, justification below 90%), extrapolation from samples.",
    next: "Audit inventory completeness and coverage at one asset; obtain a position on Art. 12(2), which covers source-level emissions, not only material sources.",
    note: "Status unchanged. New gap: OGMP 2.0 requires measurement only for material sources (Level 5 Verification Guidance, Appendix 3)." },
  { code: "06.02", readiness: "partially_resolved", setting: "OGMP 2.0 site-level measurement", event: "2026-11-17", src: ["R10", "R42"],
    observed: "Written requirements for site-level technology: validation by controlled release, site-specific wind data, uncertainty beyond the vendor's figure, detection threshold below material sources.",
    next: "Verify uncertainty and detection limits for the target asset; obtain a position on transmission and distribution assets that reach Level 5 without site-level measurement.",
    note: "Status unchanged. Gap: OGMP 2.0 exempts transmission systems and distribution grids from site-level measurement; Art. 12(3) does not." },
  { code: "10.03", readiness: "candidate_solutions", setting: "OGMP 2.0 uncertainty", event: "2026-11-17", src: ["R10", "R41"],
    observed: "Uncertainty to be stated with a 95% confidence interval (GUM); Level 5 uncertainty may remain qualitative where the law does not require a quantitative assessment.",
    next: "Obtain the decision rule for a result close to a legal limit and apply it to one near-limit case.",
    note: "Status unchanged: the guidance does not address results near a threshold." },
];

export async function reviewDecemberOgmp(connectionString: string, commit: boolean, PERIOD = "2026-12") {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const record = async (type: string, key: string | null, status = "draft"): Promise<{ id: string; created: boolean }> => {
      if (key) {
        const ex = (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0];
        if (ex) return { id: ex.id, created: false };
      }
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`, [id, type, SYSTEM, key, status]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return { id, created: true };
    };

    // 1. sources
    const codes: Record<string, string> = {};
    for (const s of SOURCES) {
      const r = await record("sources", s.key);
      if (r.created) {
        let code = "";
        do code = (await c.query<{ c: string }>("select app.next_code('R', 2, '') as c")).rows[0].c; // skip codes already taken
        while ((await c.query("select 1 from app.sources where code = $1", [code])).rowCount);
        await c.query(`insert into app.sources(id, code, workspace, title, authors_publisher, source_type, edition_text, publication_date, publication_date_precision, uri, is_public_source, limitations)
          values ($1,$2,'og',$3,$4,$5,$6,$7,$8,$9,true,$10)`, [r.id, code, s.title, s.publisher, s.type, s.edition, s.date, s.precision, s.uri, s.limitations]);
        report.push(`created source ${code} ${s.title}`);
      }
      codes[s.key] = (await c.query<{ code: string }>("select code from app.sources where id = $1", [r.id])).rows[0].code;
    }
    const srcCode = (ref: string) => ({ R41: codes["acts|source|ogmp-ur-guidance"], R42: codes["acts|source|ogmp-l5-verification"] } as Record<string, string>)[ref] ?? ref;

    // 2. solution SOL-002
    const sol = (await c.query<{ id: string; description: string | null }>("select id, description from app.solutions where code = 'SOL-002' and workspace = 'og'")).rows[0];
    if (!sol) throw new Error("SOL-002 not found.");
    if (!sol.description) {
      await c.query(`update app.solutions set description = $2, applicability = $3, limitations = $4, gap_next_step = $5, maturity = $6, regulatory_status = $7 where id = $1`,
        [sol.id, SOL.description, SOL.applicability, SOL.limitations, SOL.gap, SOL.maturity, SOL.regulatory_status]);
      await c.query("update app.records set locally_modified = true where id = $1", [sol.id]);
      report.push("assessed SOL-002 (description, applicability, limitations, maturity M4, non-binding guidance)");
    } else report.push("kept    SOL-002 assessment (already filled)");
    for (const s of SOURCES) {
      const sid = (await c.query<{ id: string }>("select id from app.sources where code = $1", [codes[s.key]])).rows[0].id;
      const l = await record("solution_sources", `links|newsol|SOL-002|src|${codes[s.key]}`);
      if (l.created) await c.query("insert into app.solution_sources(id, solution_id, source_id) values ($1,$2,$3) on conflict do nothing", [l.id, sol.id, sid]);
    }
    let links = 0;
    for (const [code, coverage, why] of NEW_LINKS) {
      const q = (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active and workspace = 'og'", [code])).rows[0];
      if (!q || (await c.query("select 1 from app.solution_issue_links where solution_id = $1 and sub_issue_id = $2", [sol.id, q.id])).rowCount) continue;
      const key = `links|sol|SOL-002|${code}`;
      if ((await c.query("select 1 from app.records where record_type = 'solution_issue_links' and import_key = $1", [key])).rowCount) continue; // removed on review
      const l = await record("solution_issue_links", key, "submitted");
      await c.query("insert into app.solution_issue_links(id, solution_id, sub_issue_id, coverage, mechanism) values ($1,$2,$3,$4,$5)", [l.id, sol.id, q.id, coverage, `${TAG} ${why}`]);
      links++;
    }
    report.push(`solution → question links proposed: ${links}`);

    // 3. December 2026 (draft) — November untouched
    const month = (await c.query<{ status: string }>("select status from app.review_months where workspace = 'og' and period = $1", [PERIOD])).rows[0];
    if (month?.status === "closed") throw new Error(`${PERIOD} is already closed: record dated corrections in the app instead.`);
    if (!month) {
      await c.query("insert into app.review_months(workspace, period, status, note) values ('og', $1, 'draft', $2)", [PERIOD, "Opened for the December review; first input: OGMP 2.0 reconciliation guidance (D42)."]);
      report.push(`opened  ${PERIOD} (draft)`);
    } else report.push(`kept    ${PERIOD} (already open, draft)`);
    for (const r of DECEMBER) {
      const q = (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active and workspace = 'og'", [r.code])).rows[0];
      if (!q) { report.push(`MISSING question ${r.code}`); continue; }
      if ((await c.query("select 1 from app.observations where period = $1 and sub_issue_id = $2 and is_current", [PERIOD, q.id])).rowCount) { report.push(`kept    December review of ${r.code} (already recorded)`); continue; }
      const ids = r.src.map(srcCode);
      const urls = ids.map((x) => (x === codes["acts|source|ogmp-ur-guidance"] ? UR_URL : x === codes["acts|source|ogmp-l5-verification"] ? VERIF_URL : null)).filter(Boolean);
      const o = await record("observations", null);
      await c.query(`insert into app.observations(id, period, sub_issue_id, workspace, readiness, setting, observed_milestone, next_milestone, change_kind, event_date, source_ids, sources, review_date, movement_note)
        values ($1,$2,$3,'og',$4,$5,$6,$7,'event',$8,$9,$10,$11,$12)`,
        [o.id, PERIOD, q.id, r.readiness, r.setting, r.observed, r.next, r.event, ids.join(" "), urls.join("\n") || null, REVIEW_DATE, r.note]);
      report.push(`reviewed ${r.code} → ${r.readiness} (draft)`);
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

if (process.argv[1] && process.argv[1].endsWith("review-2026-12-ogmp.ts")) {
  reviewDecemberOgmp(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted. Open Monthly review → 2026-12 to check, edit or complete the reviews." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
