/**
 * Clear question titles (D45, owner-validated 9 Dec 2026; oil & gas and coal): each active question gets a plain-language title, used everywhere
 * (there is no separate "official" title; the success criterion is unchanged). Codes do not change. Records are marked
 * edited on the platform, so a re-import of an older workbook cannot bring the former titles back; the register export
 * carries the new ones. Idempotent: a title already set is kept. Titles of #15, #16 and #19 as revised on 23 Dec 2026 (D53).
 *   npx tsx scripts/retitle-questions-2026-12.ts            (dry-run)
 *   npx tsx scripts/retitle-questions-2026-12.ts --commit
 */
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";

/** oil & gas codes whose title or numbering D52 changed (scripts/restructure-2026-12-14.ts) */
const D52_CODES = new Set(["06.01", "06.02", "07.01", "07.02", "07.03", "08.01", "08.02", "09.01", "09.02", "09.03", "10.01", "11.01", "11.02", "12.01", "12.02", "13.01", "13.02", "14.02", "18.01"]);

export const TITLES: Record<string, [string, string][]> = {
  og: [
    ["01.01", "Identify the producer and site behind each cargo"],
    ["01.02", "Trace origin through traders and mixed (commingled) volumes"],
    ["01.03", "Handle volumes whose producer is unknown"],
    ["02.01", "Minimum data each seller must pass on"],
    ["02.02", "Right to obtain data despite confidentiality (incl. JVs)"],
    ["02.03", "Data actually reaching the importer through the chain"],
    ["03.01", "Keep MRV data attached to the physical cargo (Trace & Claim)"],
    ["03.02", "Conditions for using certificates detached from the cargo (Book & Claim)"],
    ["03.03", "Issue, transfer and cancel certificates without double use"],
    ["04.01", "Contract clauses obliging suppliers to provide data"],
    ["04.02", "Prove \"reasonable efforts\" under existing contracts"],
    ["04.03", "Who is liable when upstream data is wrong"],
    ["06.01", "Measure emissions source by source"],
    ["06.02", "Measure whole-site emissions independently"],
    ["06.03", "Reconcile source and site measurements (OGMP Level 5)"],
    ["07.01", "Accreditation of verifiers working outside the EU"],
    ["07.02", "Enough competent verifiers available in time"],
    ["08.01", "Minimum rules a certification scheme must meet"],
    ["08.02", "Independent audit of a full certificate file"],
    ["08.03", "Certificates that lead to real emission cuts"],
    ["09.01", "Compare OGMP 2.0 Level 5 with EU requirements"],
    ["09.02", "Compare other national and industry MRV systems with EU requirements"],
    ["09.04", "Show a non-EU verifier meets EU standards (Arts 8–9)"],
    ["10.01", "What is included and what intensity is divided by"],
    ["10.02", "Turn measurements into a yearly figure"],
    ["10.03", "Treat uncertainty close to the intensity limits"],
    ["11.01", "Meet the leak detection and repair (LDAR) requirements"],
    ["11.02", "Get alternative LDAR or continuous monitoring approved"],
    ["11.03", "Repair deadlines and documented exceptions"],
    ["12.01", "Record and measure every venting and flaring event"],
    ["12.02", "Technologies to capture or destroy vented methane"],
    ["12.03", "Justify unavoidable venting and flaring"],
    ["13.01", "Confirm and rank detected emission alerts"],
    ["13.02", "Turn an alert into a repair order with an owner (incl. JVs)"],
    ["13.03", "Prove the leak is fixed and stays fixed"],
    ["14.01", "Agree pilot design and acceptance criteria in advance"],
    ["14.02", "Written authority decision on a real cargo"],
    ["14.03", "Same decision across providers and Member States"],
    ["15.01", "Evidence and procedure for country-level MRV equivalence"],
    ["15.02", "Criteria for robust equivalent verification"],
    ["16.01", "Competent authorities in each Member State: roles, powers and resources"],
    ["16.02", "Penalty legislation in each Member State and transition period for each requirement"],
    ["16.03", "Coordination and consistency for equal treatment in all Member States"],
    ["18.01", "Shared definitions for methods, units and periods"],
    ["18.02", "Data quality checks and correction history"],
    ["18.03", "Compare producers fairly despite different data"],
    ["19.01", "Data structures aligned with EUMR requirements"],
    ["19.02", "A single certificate attached to every volume imported into the EU"],
    ["19.03", "Public list of registries recognised for EUMR compliance"],
    ["20.01", "Technical feasibility of retrofits on real sites"],
    ["20.02", "Cost, payback and financing of abatement"],
    ["20.03", "Equipment, skills and lead times to scale up"],
    ["22.01", "Inventory and measurement of abandoned wells"],
    ["22.03", "Who pays to monitor and close orphaned assets"],
    ["22.04", "Decommissioned offshore wells and platforms"],
  ],
  coal: [
    ["C01.01", "Identify each mine consistently across datasets"],
    ["C01.02", "Include every mine source within the reporting boundary"],
    ["C01.03", "Who reports shared plants or mines after a change of owner"],
    ["C02.01", "Recalculate each shaft's yearly methane"],
    ["C02.02", "Meters that meet accuracy and uptime requirements"],
    ["C02.03", "Reconcile parallel shafts with independent measurements"],
    ["C03.01", "Emission factors that reflect the actual coal seams"],
    ["C03.02", "Check open-pit estimates against independent observations"],
    ["C03.03", "Separate neighbouring pits and non-mine sources"],
    ["C04.01", "Meter captured gas by destination (use, flare, vent)"],
    ["C04.02", "Improve gas drainage safely with better instruments"],
    ["C04.03", "Real methane destruction, not design efficiency"],
    ["C05.01", "Cover handling and preparation emissions on site"],
    ["C05.02", "Recalculate post-mining factors every year"],
    ["C05.03", "Keep raw, saleable and blended tonnes separate"],
    ["C06.01", "Link independent observations to a specific mine"],
    ["C06.02", "Get alerts to someone who can act"],
    ["C06.03", "Prove the emission is fixed and stays fixed"],
    ["C07.01", "Calculate the venting limits for thermal coal mines"],
    ["C07.02", "Which venting limit applies to coking and mixed mines"],
    ["C07.03", "Mitigation that passes the mine safety review"],
    ["C08.01", "A working ventilation-air methane (VAM) unit at a named mine"],
    ["C08.02", "An EU site ready to build a VAM unit"],
    ["C08.03", "Financing for VAM abatement"],
    ["C09.01", "Put captured drainage gas to use"],
    ["C09.02", "Justify exceptions to the drainage venting ban"],
    ["C09.03", "Report venting and flaring events within 48 hours"],
    ["C10.01", "Complete inventory of mines closed since 1954"],
    ["C10.02", "Monitor every closed-mine element above 0.5 t CH4/year"],
    ["C10.03", "Justify ending monitoring and flooded-mine exemptions"],
    ["C11.01", "Who is responsible for a closed or abandoned mine"],
    ["C11.02", "Turn mitigation plans into funded work"],
    ["C11.03", "Keep recovering methane as mines flood"],
    ["C12.01", "Trace a single-origin shipment back to its mine"],
    ["C12.02", "Keep MRV data through blending"],
    ["C12.03", "Disclose and handle coal of unknown origin"],
    ["C13.01", "Importers able to complete the Annex IX report"],
    ["C13.02", "Contract clauses that secure mine data in time"],
    ["C13.03", "Use compliance documents without double counting"],
    ["C14.01", "Show a non-EU mine meets Art. 20-equivalent MRV"],
    ["C14.02", "Competent, independent verifiers for coal mines"],
    ["C14.03", "Written authority acceptance of a verified coal dossier"],
    ["C15.01", "Calculate a mine's methane intensity reproducibly"],
    ["C15.02", "Intensity of a blend or portfolio"],
    ["C15.03", "Show that a lower intensity reflects real abatement"],
    ["C16.01", "Published operator reports, mine by mine"],
    ["C16.02", "Follow an inspection finding until it is fixed"],
    ["C16.03", "Track date changes for each obligation"],
    ["C17.01", "Steel buyers able to spot high-emitting mines"],
    ["C17.02", "Methane requirements in steel purchase contracts"],
    ["C17.03", "Buyer pressure leading to changes at the mine"],
    ["C18.01", "Compare a non-EU country's coal rules with the EU's"],
    ["C18.02", "Formal EU recognition of a non-EU country for coal"],
    ["C18.03", "Reuse a recognition in another basin or country"],
  ],
};

export async function retitleQuestions(connectionString: string, commit: boolean, workspaces = Object.keys(TITLES)) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    // questions renumbered or retitled by D52 (14 Dec 2026) keep their later title
    const d52 = (await c.query("select 1 from app.removed_questions where workspace = 'og' and removed_on = '2026-12-14'")).rowCount ? D52_CODES : new Set<string>();
    for (const ws of workspaces) {
      let changed = 0;
      for (const [code, title] of TITLES[ws] ?? []) {
        if (ws === "og" && d52.has(code)) continue;
        const cur = (await c.query<{ id: string; title: string }>(
          "select id, title from app.sub_issues where workspace = $1 and code = $2 and taxonomy_version = 'v03' and active",
          [ws, code])).rows;
        if (cur.length !== 1) { report.push(`MISSING ${ws} ${code}: no single active question with this code (left unchanged)`); continue; }
        if (cur[0].title === title) continue;
        await c.query("update app.sub_issues set title = $2 where id = $1", [cur[0].id, title]);
        await c.query("update app.records set locally_modified = true where id = $1", [cur[0].id]);
        report.push(`${ws} ${code}: "${cur[0].title}" → "${title}"`);
        changed++;
      }
      report.push(`${ws}: ${changed} title(s) changed, ${(TITLES[ws] ?? []).length - changed} already set or missing`);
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

if (process.argv[1] && process.argv[1].endsWith("retitle-questions-2026-12.ts")) {
  retitleQuestions(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
