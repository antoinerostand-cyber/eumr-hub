/**
 * Proposed links between questions and the records that support their status (prepared 2026-12-03, TO VALIDATE):
 *  1. solutions → the questions they address (solutions were linked to issues only);
 *  2. the SOL-001 pilot → the questions it tests;
 *  2b. new solution records for approaches the reviews cite (laws, Commission guidance, protocols, methods);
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


/**
 * New solution records for approaches that the November reviews cite but that had no solution record
 * (laws, Commission guidance, protocols, methods). Each lists the sources it comes from and the questions it addresses.
 */
type NewSolution = { key: string; workspace: "og" | "coal"; title: string; provider: string; type: string; description: string; gap: string; sourceIds?: string[]; questions: [string, string][] };
export const NEW_SOLUTIONS: NewSolution[] = [
  // ---- oil & gas
  { key: "og-eumr-operator-obligations", workspace: "og", title: "EU Methane Regulation — operator obligations (LDAR, repair deadlines, venting and flaring, exceptions)",
    provider: "EU legislator (Regulation (EU) 2024/1787)", type: "regulatory_guidance",
    description: "Regulation (EU) 2024/1787 specifies LDAR, repair deadlines, venting and flaring restrictions, exceptions and record-keeping. https://eur-lex.europa.eu/eli/reg/2024/1787/oj",
    gap: "A legal requirement, not proof of practice: an actual deferral, repair and exception file is still needed.",
    questions: [["11.03", "Repair deadlines, exceptions and record-keeping are specified."], ["12.03", "Exceptions and documentation duties are specified."]] },
  { key: "og-third-country-route", workspace: "og", title: "Third-country equivalence route (Art. 28(5)(b) and 28(6)) and Commission criteria",
    provider: "EU legislator / European Commission", type: "regulatory_guidance",
    description: "Article 28 provides a route to a third-country determination; Commission guidance lists the evidence expected on MRV and enforcement. An article-by-article crosswalk is the proposed comparison method.",
    gap: "No determination for a named country yet; the implementing act on the procedure is expected (see Commission acts IA-005).",
    questions: [["15.01", "Article 28(6) identifies the route."], ["15.02", "Published criteria on MRV and enforcement evidence."], ["15.03", "The legal route exists; scope for a named country to agree."],
      ["09.02", "Article-by-article crosswalk proposed for alternative regimes."]] },
  { key: "og-commission-importer-guidance", workspace: "og", title: "Commission guidance on import requirements (importer Q&A)",
    provider: "European Commission (DG ENER)", type: "regulatory_guidance",
    description: "Commission web guidance on import requirements: missing data, reasonable efforts, reporting cases. https://energy.ec.europa.eu/topics/carbon-management-and-fossil-fuels/methane-emissions/methane-regulation-import-requirements_en",
    gap: "Guidance, not a decision on a specific dossier.",
    questions: [["01.03", "Explains how an importer justifies missing data."], ["04.02", "Criteria for documenting reasonable efforts."]] },
  { key: "og-catf-intensity-methods", workspace: "og", title: "Methane-intensity calculation and allocation methods (CATF, 2026)",
    provider: "Clean Air Task Force", type: "methodology",
    description: "Published methods for production boundaries, allocation through commingled streams and portfolio intensity. https://www.catf.us/wp-content/uploads/2026/02/methane-intensity-oil-gas-production.pdf",
    gap: "Combining portfolios, co-products and partial lots, and boundary differences between producers, remain open.",
    questions: [["05.01", "Allocation of intensity through commingled streams."], ["05.03", "Production allocation methods for portfolios."], ["18.03", "Comparison design across producers."]] },
  { key: "og-france-implementation", workspace: "og", title: "French national implementation (reporting process, responsibilities, submission instructions)",
    provider: "French Ministry for Ecological Transition", type: "regulatory_guidance",
    description: "National page describing the reporting process, institutional responsibilities and submission requirements. https://www.ecologie.gouv.fr/politiques-publiques/reduction-emissions-methane-secteur-lenergie",
    gap: "Staffing, caseload and processing times are not documented.",
    questions: [["16.01", "National reporting process and responsibilities described."], ["19.03", "National submission and confidentiality instructions."]] },
  { key: "og-transition-tracking", workspace: "og", title: "Penalties recommendation (EU) 2026/1835 and agreed targeted amendment (transition dates)",
    provider: "European Commission / EU co-legislators", type: "regulatory_guidance",
    description: "Recommendation (EU) 2026/1835 on penalties and the provisional agreement on the targeted amendment give a basis for tracking application dates. https://eur-lex.europa.eu/eli/reco/2026/1835/oj",
    gap: "Dates are not binding until the amendment is published in the Official Journal (see Commission acts IA-002).",
    questions: [["16.02", "Penalties guidance and the agreed dates."]] },
  { key: "og-abatement-cost-data", workspace: "og", title: "Abatement cost curves and technology cost data (IEA Global Methane Tracker, US EPA Natural Gas STAR)",
    provider: "IEA / US EPA", type: "institutional_research",
    description: "Cost curves and technology cost data support appraisal of abatement investments. https://www.iea.org/reports/global-methane-tracker-2026",
    gap: "Site-specific returns and measured abatement still need to be reconciled.",
    questions: [["20.02", "Cost curves support investment appraisal."]] },
  { key: "og-era-alberta-portfolio", workspace: "og", title: "Emissions Reduction Alberta methane funding portfolio",
    provider: "Emissions Reduction Alberta", type: "operational_cases",
    description: "A funded Alberta portfolio identifies methane-reduction projects for deployment.",
    gap: "Does not quantify available crews, installation slots or rollout capacity.",
    questions: [["20.03", "Funded portfolio of projects identified."]] },
  // ---- coal
  { key: "coal-eumr-mine-obligations", workspace: "coal", title: "EU Methane Regulation — coal mine obligations (Arts 19–26, Annexes VI–VIII)",
    provider: "EU legislator (Regulation (EU) 2024/1787)", type: "regulatory_guidance", sourceIds: ["LAW"],
    description: "Source boundary, measurement (continuous shaft and drainage, quarterly surface factors, post-mining factors), venting and flaring restrictions, notifications, closed and abandoned mines, mitigation plans, inspections.",
    gap: "Legal requirements: compliance in a named mine still needs its own records.",
    questions: [["C01.02", "Article 19 defines source classes."], ["C01.03", "Annex VI separates mine and station reporting."], ["C02.02", "Article 20 sets metering criteria."],
      ["C03.01", "Quarterly deposit-specific factors required."], ["C04.01", "Continuous measurement of vented and flared releases."], ["C04.03", "Article 22 design criterion for flaring."],
      ["C05.01", "Article 19 includes on-site post-mining activities."], ["C05.02", "Article 20(5) post-mining factors."], ["C07.01", "Article 22(2) thresholds for non-coking mines."],
      ["C07.02", "Article 22(3) delegated act for coking coal."], ["C09.02", "Article 22(1) exception conditions."], ["C09.03", "Article 23 notification duties."],
      ["C10.03", "Article 25 monitoring exits and flooded-mine exemptions."], ["C11.01", "Closed, abandoned and alternative-use distinctions."], ["C11.02", "Article 26 mitigation plans."],
      ["C16.02", "Inspection and enforcement powers."]] },
  { key: "coal-reco-2026-1834", workspace: "coal", title: "Commission Recommendation (EU) 2026/1834 — compliance documents, model clauses and quantity matching (coal)",
    provider: "European Commission", type: "regulatory_guidance", sourceIds: ["CLAUSE"],
    description: "The 2026 recommendation covers coal: model contract clauses, compliance documents and documentary quantity matching. https://eur-lex.europa.eu/eli/reco/2026/1834/oj/eng",
    gap: "No reviewed coal cargo demonstrates authority acceptance across the chain.",
    questions: [["C12.02", "Matching controls for blended parcels."], ["C13.02", "Model clauses to secure upstream evidence."], ["C13.03", "Compliance documents without duplicate claims."],
      ["C15.02", "Documentary quantity matching for blends."], ["C17.02", "Clause template for steel buyers."]] },
  { key: "coal-art28-route", workspace: "coal", title: "Article 28 importer route for coal and Commission importer guidance",
    provider: "EU legislator / European Commission", type: "regulatory_guidance", sourceIds: ["LAW", "GUIDE"],
    description: "Article 28 points coal to Article 20-equivalent MRV with verification under Arts 8–9; Article 28(6) gives the third-country route; Commission guidance explains importer duties.",
    gap: "No written acceptance of an imported coal dossier, and no country recognition for coal, verified so far.",
    questions: [["C14.01", "Article 28 points coal to Article 20."], ["C14.02", "Verification requirements and importer guidance."], ["C14.03", "The legal route for a verified dossier."],
      ["C18.02", "Article 28(6) recognition route."], ["C13.01", "Importer information requirements."]] },
  { key: "coal-france-import-instructions", workspace: "coal", title: "French import declaration instructions for coal",
    provider: "French Ministry for Ecological Transition", type: "regulatory_guidance", sourceIds: ["FR"],
    description: "France specifies the coal information required in import declarations.",
    gap: "An instruction is distinct from an accepted complete dossier.",
    questions: [["C13.01", "Coal information for import declarations."], ["C13.03", "National instructions for compliance documents."]] },
  { key: "coal-unece-guidance", workspace: "coal", title: "UNECE best practice guidance on coal mine methane and ventilation-air methane",
    provider: "UNECE", type: "methodology", sourceIds: ["VAM"],
    description: "Guidance on site-specific ventilation safety, drainage and ventilation-air methane mitigation.",
    gap: "Readiness at a commercial shaft and safety acceptance must be shown site by site.",
    questions: [["C07.03", "Site-specific ventilation safety guidance."], ["C08.02", "Studies and testing path for VAM projects."], ["C18.03", "Reference methods to transfer between basins."]] },
  { key: "coal-national-measurement-rules", workspace: "coal", title: "National coal methane measurement and reporting rules (Australia NGER, US 40 CFR 98 subpart FF, others)",
    provider: "National regulators", type: "regulatory_guidance", sourceIds: ["AUS", "USA"],
    description: "Benchmarks for underground and open-cut measurement, factors and reporting, usable as comparators in a crosswalk.",
    gap: "Materially different scopes; a safety or inventory rule covers only part of the EU test.",
    questions: [["C03.01", "Australian measurement rules as comparator."], ["C14.01", "National rules supply crosswalk inputs."], ["C18.01", "Benchmarks for equivalent sources and methods."], ["C18.03", "International cases as candidate methods."]] },
  { key: "coal-mars-alerts", workspace: "coal", title: "UNEP MARS satellite alerts extended to coal",
    provider: "UNEP IMEO", type: "operational_cases", sourceIds: ["MARS"],
    description: "Satellite methane alerts now cover coal mines and are notified to governments and operators.",
    gap: "A coal-specific closure series covering the full test is not yet established.",
    questions: [["C06.03", "Independent observation to verify closure and recurrence."], ["C17.03", "Measurement infrastructure for buyer engagement."]] },
  { key: "coal-supply-chain-transparency", workspace: "coal", title: "Coal supply-chain transparency precedents (Dutch Coal Covenant, trade statistics)",
    provider: "Dutch coal covenant parties / UN Comtrade", type: "operational_cases", sourceIds: ["CHAIN", "TRADE"],
    description: "Transparency precedents and trade statistics identify origin countries and suppliers.",
    gap: "Neither traces a specific EU shipment to a mine.",
    questions: [["C12.01", "Origin countries and suppliers identified."], ["C05.03", "Bridge between mine metrics and traded product."]] },
  { key: "coal-amendment-tracking", workspace: "coal", title: "Targeted amendment of the Methane Regulation — legislative calendar (coal provisions)",
    provider: "EU co-legislators", type: "regulatory_guidance", sourceIds: ["DEAL", "TEXT", "EP", "AGENDA"],
    description: "Agreed text, Parliament first-reading position (26 November 2026) and provisional Council agenda.",
    gap: "Check the Official Journal before changing operative dates.",
    questions: [["C16.03", "Calendar changes to track."]] },
];

/** Further links from existing solutions to questions whose November review relies on them. */
export const EXTRA_SOLUTION_LINKS: Record<string, [string, string][]> = {
  "SOL-002": [["10.02", "OGMP guidance on annual reporting and sampling."], ["10.03", "OGMP guidance on uncertainty."], ["18.03", "Common OGMP reporting guidance for comparison."],
    ["17.02", "OGMP implementation plan template for joint mitigation planning."]],
  "SOL-004": [["10.02", "The EEMDL protocol covers annual reporting and sampling."], ["18.02", "The protocol specifies QA/QC and data management."]],
  "SOL-006": [["01.03", "The recommendation covers missing-data situations."], ["02.02", "Model clause on disclosure and confidential information."],
    ["04.01", "Optional model language along a contract chain."], ["04.02", "Context for documenting reasonable efforts."], ["05.01", "Quantity caps for commingled streams."],
    ["05.03", "Partial lots and portfolio conditions."], ["14.01", "EU criteria to design a common pilot."], ["16.03", "Consideration of another authority's decision."],
    ["19.03", "Submission and confidentiality requirements."]],
  "CO-S02": [["C15.03", "Mine-level datasets for measured change."], ["C17.02", "Collaborative route for steel buyers (Steel Methane Programme)."], ["C17.03", "Engagement and measurement infrastructure."]],
  "CO-S10": [["C11.02", "Cash-flow model to finance mitigation plans."]],
};

export async function seedQuestionLinks(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  const unresolved: string[] = [];
  const counts = { solution: 0, pilot: 0, evidence: 0, kept: 0, newSolutions: 0 };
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

    // new solution records (created once; codes allocated after the highest existing code)
    const newCodes = new Map<string, string>();
    for (const ns of NEW_SOLUTIONS) {
      const r = await record("solutions", KEY(`newsol|${ns.key}`));
      if (r.created) {
        const prefix = ns.workspace === "coal" ? "CO-S" : "SOL-";
        const n = (await c.query<{ n: number }>(`select coalesce(max(substring(code from length($1) + 1)::int), 0) + 1 as n from app.solutions where code ~ ('^' || $1 || '[0-9]+$')`, [prefix])).rows[0].n;
        const code = prefix + String(n).padStart(ns.workspace === "coal" ? 2 : 3, "0");
        await c.query(`insert into app.solutions(id, code, workspace, title, provider_text, solution_type, description, gap_next_step, maturity, regulatory_status, evidence_quality)
          values ($1,$2,$3,$4,$5,$6,$7,$8,'not_assessed','not_assessed','{}')`, [r.id, code, ns.workspace, ns.title, ns.provider, ns.type, `${ns.description}\n\n${TAG} solution record created from the sources cited in the November reviews.`, ns.gap]);
        newCodes.set(ns.key, code);
        counts.newSolutions++;
        report.push(`new solution ${code} ${ns.title}`);
        for (const sid of ns.sourceIds ?? []) {
          const src = (await c.query<{ id: string }>("select id from app.sources where code = $1 and workspace = $2", [sid, ns.workspace])).rows[0];
          if (!src) { unresolved.push(`${code}: source ${sid} not found`); continue; }
          const l = await record("solution_sources", KEY(`newsol|${ns.key}|src|${sid}`));
          if (l.created) await c.query("insert into app.solution_sources(id, solution_id, source_id) values ($1,$2,$3)", [l.id, r.id, src.id]);
        }
      } else {
        newCodes.set(ns.key, (await c.query<{ code: string }>("select code from app.solutions where id = $1", [r.id])).rows[0].code);
      }
    }
    await c.query(`insert into app.code_counters(prefix, next_value) select 'SOL', coalesce(max(substring(code from 5)::int),0)+1 from app.solutions where code ~ '^SOL-[0-9]+$'
      on conflict (prefix) do update set next_value = greatest(app.code_counters.next_value, excluded.next_value)`);
    const allLinks: [string, [string, string][]][] = [
      ...Object.entries(SOLUTION_LINKS), ...Object.entries(EXTRA_SOLUTION_LINKS),
      ...NEW_SOLUTIONS.map((ns) => [newCodes.get(ns.key)!, ns.questions] as [string, [string, string][]]),
    ];
    for (const [sol, links] of allLinks) {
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
    report.unshift(`new solution records: ${counts.newSolutions}; solution → question links created: ${counts.solution}; pilot → question links: ${counts.pilot}; evidence items from November reviews: ${counts.evidence}; already present (kept): ${counts.kept}`);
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
