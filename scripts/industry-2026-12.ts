/**
 * December 2026 industry review (D51, owner decision 14 Dec 2026, from an external analyst brief checked source by source).
 * Every source below was read before recording (TotalEnergies MethaneLive could not be read: not recorded).
 * The OGMP 2.0 Level 5 Verification Guidance named by the brief is already held (D42) and is not added again.
 *  1. six oil & gas sources (operator, supplier, industry initiative, US regulator), each with its limitations;
 *  2. 16 question → source links, Submitted (validate them in Review → Proposals to validate);
 *  3. December 2026 (draft) reviews, as decided by the owner: 13.02 and 20.03 raised to Under validation (never lowered);
 *     06.02, 06.03, 07.01, 07.02, 09.01, 09.04, 11.02, 13.03 keep their status and get the new evidence.
 *     A December review already recorded is completed (text appended once, sources added), never replaced;
 *     a question with no December review gets one carrying its latest earlier status.
 * Idempotent: every source and link has an import key; the appended text carries a marker; a removed link is not re-created.
 *   npx tsx scripts/industry-2026-12.ts            (dry-run)
 *   npx tsx scripts/industry-2026-12.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const K = "ind2026";
const REVIEW_DATE = "2026-12-14";
export const MARKER = "[Industry review, 14 Dec 2026]";

type Src = { slug: string; title: string; publisher: string; type: string; edition: string; date: string; precision: "day" | "month"; uri: string; limitations: string };
export const SOURCES: Src[] = [
  { slug: "eni-methane-report-2026", title: "Eni Methane Report 2026", publisher: "Eni S.p.A. (operator)", type: "Operator report (company provenance)",
    edition: "December 2026", date: "2026-12-01", precision: "month",
    uri: "https://www.eni.com/content/dam/enicom/documents/eng/sustainability/2026/Eni-Methane-Report-2026.pdf",
    limitations: "Company report. K3 drone (ATEX Zone 2, resident on site, autonomous) in a long-run test at Val d'Agri and Trecate (Italy) in 2025–2026 to detect and quantify fugitive emissions; adoption still being evaluated (PDF p. 12). Abu Rudeis (Egypt): venting pilot on 9 chemical injection pumps (2024), then 135 pumps (>90% of installed) converted to compressed air or electric drive within eight months, full implementation 2025 (PDF p. 13). Drone campaigns used for Level 5 site-level measurements on part of the non-operated portfolio. Not independently verified." },
  { slug: "longpath-l5-white-paper", title: "Continuous Site-Level Measurement for OGMP 2.0 Level 5", publisher: "LongPath Technologies (equipment and service supplier)",
    type: "Supplier white paper (commercial provenance)", edition: "23 November 2026", date: "2026-11-23", precision: "day",
    uri: "https://www.longpathtech.com/resources/continuous-site-level-measurement-ogmp-2-level-5-white-paper",
    limitations: "Vendor paper: continuous laser fenceline data give per-site emission time series (annual mean and confidence interval) for reconciliation with source-level inventories; cites controlled-release validation (slope 0.9, R² 0.92) and >97% true-positive alerts from its own peer-reviewed studies. States that UNEP approved, for RY2025, Level 5 reporting using continuous monitoring as the only site-level source. Commercial provenance; no UNEP statement quoted." },
  { slug: "longpath-jonah-l5", title: "LongPath continuous monitoring provides site-level measurement and reconciliation for Jonah Energy's 2025 OGMP 2.0 Level 5 Gold Standard",
    publisher: "LongPath Technologies (equipment and service supplier)", type: "Supplier press release (commercial provenance)", edition: "10 November 2026", date: "2026-11-10", precision: "day",
    uri: "https://www.longpathtech.com/resources/jonah-energy-ogmp-2-0-level-5-gold-standard-continuous-monitoring",
    limitations: "Supplier announcement: Jonah Energy's RY2025 Level 5 Gold Standard for its New Mexico (Permian) assets used LongPath continuous monitoring as the only site-level data source; Wyoming coverage >99% of production. Jonah's view is a quote inside the supplier's release, not an independent confirmation. Joint technical paper announced, not yet published." },
  { slug: "clean-annual-report-2026-27", title: "CLEAN Annual Report 2026-27 — Cheniere, Sabine Pass Liquefaction: QMRV programme for OGMP 2.0 (pp. 44–48)",
    publisher: "JOGMEC — CLEAN Secretariat (Coalition for LNG Emission Abatement toward Net-zero); chapter contributed by Cheniere", type: "Industry initiative report (operator contribution)",
    edition: "November 2026", date: "2026-11-01", precision: "month", uri: "https://www.jogmec.go.jp/content/300804945.pdf",
    limitations: "Operator contribution in a buyers' initiative report. Sabine Pass: OGMP 2.0 Level 5 Gold Standard for a second year, quarterly measurements reconciled with independent annual measurements (aerially directed Level 5 programme), third-party limited assurance (ISAE 3000) by ERM CVS, technical validation by the University of Texas at Austin; Cargo Emission Tags verified by SGS against ISO 14067. Names as challenges the limited expertise and standards for third-party verification of Level 5 inventories. Not an EU accreditation or authority decision." },
  { slug: "sensirion-totalenergies-scaling", title: "Sensirion Connected Solutions and TotalEnergies scale continuous methane monitoring",
    publisher: "Sensirion Connected Solutions (equipment supplier)", type: "Supplier news (commercial provenance)", edition: "2 October 2026", date: "2026-10-02", precision: "day",
    uri: "https://sensirion-connected.com/company/news/press-releases-and-news/article/news-totalenergies",
    limitations: "Supplier statement: several thousand Nubo Sphere nodes on hundreds of TotalEnergies sites (US Barnett; Argentina Neuquén and Tierra del Fuego); operations and HSE teams use the data to detect, prioritise and repair emission events, embedded in site integrity management, LDAR planning and operations; SCADA integration in preparation. No repair times or verified closure figures." },
  { slug: "epa-matm-register", title: "Oil and Gas Alternative Test Methods — approved Methane Alternative Test Methods (MATM)",
    publisher: "US Environmental Protection Agency", type: "Regulatory register (third country)", edition: "Consulted 14 December 2026; latest approval 17 November 2026", date: "2026-11-17", precision: "day",
    uri: "https://www.epa.gov/emc/oil-and-gas-alternative-test-methods",
    limitations: "US approvals under 40 CFR 60.5398b(d) of advanced detection technologies for periodic screening, continuous monitoring or super-emitter detection, each with a stated detection threshold. Examples: LongPath MATM-005 (21 Feb 2025), Sensirion MATM-009 (15 Apr 2025), GHGSat MATM-019 (20 Oct 2026), Distran MATM-022 (17 Nov 2026). US rule only: a precedent for an approval procedure, not an EU decision." },
];

/** [question, source slug, context] — oil & gas workspace */
export const LINKS: [string, string, string][] = [
  ["06.02", "eni-methane-report-2026", "Operator use of drone campaigns for Level 5 site-level measurement (part of the non-operated portfolio)."],
  ["12.02", "eni-methane-report-2026", "Venting abatement at scale: 135 chemical injection pumps converted from gas to air or electric drive within eight months after a 9-pump pilot (Egypt)."],
  ["20.03", "eni-methane-report-2026", "Lead time evidence: pump conversion rolled out in eight months; resident ATEX drone under long-run test in two Italian plants."],
  ["06.02", "longpath-l5-white-paper", "Supplier method for continuous site-level measurement (time series, annual mean with confidence interval); validation figures from the supplier's own studies."],
  ["06.03", "longpath-l5-white-paper", "Supplier method to reconcile continuous site-level data with source-level inventories for Level 5."],
  ["09.01", "longpath-l5-white-paper", "Claims continuous monitoring accepted by UNEP as sole site-level source (RY2025) — to compare with OGMP recommendations cited by OIES (R40)."],
  ["06.03", "longpath-jonah-l5", "Named case: Jonah Energy RY2025 Level 5 Gold Standard with continuous monitoring as the only site-level source (supplier statement)."],
  ["09.01", "longpath-jonah-l5", "Apparent discrepancy with OGMP guidance on continuous monitoring alone; to clarify with UNEP/IMEO."],
  ["03.01", "clean-annual-report-2026-27", "Cargo Emission Tags (FOB or ex-ship) generated from asset-level Level 5 data and verified by SGS (ISO 14067)."],
  ["06.03", "clean-annual-report-2026-27", "Named LNG case: quarterly measurements reconciled with independent annual measurements; Level 5 Gold for a second year."],
  ["07.02", "clean-annual-report-2026-27", "Operator names limited expertise and standards for third-party verification of Level 5 inventories; precedent of ERM CVS and SGS engagements."],
  ["09.04", "clean-annual-report-2026-27", "Named non-EU verification: ERM CVS limited assurance (ISAE 3000) on a Level 5 inventory — to assess against Arts 8–9."],
  ["13.01", "sensirion-totalenergies-scaling", "Continuous-monitoring alerts used by operations and HSE to detect and prioritise emission events (supplier statement)."],
  ["13.02", "sensirion-totalenergies-scaling", "Data embedded in site integrity management, LDAR planning and operations workflows for repair (operated assets)."],
  ["20.03", "sensirion-totalenergies-scaling", "Deployment at scale: several thousand nodes on hundreds of sites in two countries."],
  ["11.02", "epa-matm-register", "Regulatory precedent: US approval procedure for alternative detection methods with stated detection thresholds (approvals MATM-001 to MATM-022 since Jan 2025)."],
];

type Review = { code: string; raiseTo?: string; setting: string; event: string; src: string[]; observed: string; next: string; note: string };
/** December reviews (owner decision). src: source slugs of this script or existing codes. */
export const REVIEWS: Review[] = [
  { code: "13.02", raiseTo: "under_validation", setting: "Operator continuous-monitoring workflows", event: "2026-10-02", src: ["sensirion-totalenergies-scaling", "longpath-jonah-l5"],
    observed: "Operators use continuous-monitoring alerts in routine work: TotalEnergies (with Sensirion) embeds the data in site integrity management, LDAR planning and operations, with operations and HSE teams prioritising and repairing events (US, Argentina); Jonah Energy's field teams act on the same alerts that feed its Level 5 report.",
    next: "Obtain one operator's documented chain alert → work order → owner → closure, including one non-operated joint venture.",
    note: "operational integration shown at scale on operated assets; supplier-provided evidence; the joint-venture part is not yet evidenced." },
  { code: "20.03", raiseTo: "under_validation", setting: "Deployment of monitoring and abatement at scale", event: "2026-12-09", src: ["R51", "sensirion-totalenergies-scaling", "eni-methane-report-2026"],
    observed: "ExxonMobil doubled its continuous-monitoring network to ~1,000 key Permian sites in eight months (R51); TotalEnergies has several thousand sensor nodes on hundreds of sites; Eni converted 135 venting pumps in eight months after a 9-pump pilot and is testing a resident ATEX drone.",
    next: "Quantify lead times, equipment and skills for a non-US producer supplying the EU, and supplier capacity.",
    note: "deployment speed shown by three operators; company and supplier statements, not independently verified." },
  { code: "06.03", setting: "OGMP 2.0 Level 5", event: "2026-11-10", src: ["longpath-jonah-l5", "clean-annual-report-2026-27", "longpath-l5-white-paper"],
    observed: "Two named Level 5 cases: Jonah Energy (RY2025, continuous monitoring as sole site-level source, supplier statement) and Cheniere Sabine Pass (quarterly measurements reconciled with independent annual measurements, ERM CVS limited assurance, UT Austin validation).",
    next: "Check both cases against the full success criterion, including acceptance under Art. 12(3).", note: "complementary cases reinforce the assessment." },
  { code: "06.02", setting: "Site-level measurement", event: "2026-11-23", src: ["longpath-l5-white-paper", "eni-methane-report-2026"],
    observed: "Continuous site-level time series proposed for Level 5 (supplier validation figures); Eni uses drone campaigns for site-level measurement.",
    next: "Obtain independent validation of a continuous system's site-level quantification.", note: "evidence reinforced." },
  { code: "07.01", setting: "Non-EU verification", event: "2026-11-01", src: ["clean-annual-report-2026-27"],
    observed: "ERM CVS provides limited assurance (ISAE 3000) on Cheniere's Level 5 inventory; the OGMP Level 5 Verification Guidance is already held (D42).",
    next: "Obtain the accreditation certificate and scope of a named verifier against EU requirements.", note: "pending accreditation evidence." },
  { code: "07.02", setting: "Verifier capacity", event: "2026-11-01", src: ["clean-annual-report-2026-27"],
    observed: "Existing capability (ERM CVS, SGS, UT Austin on one LNG operator) but the operator itself names limited expertise and standards for third-party verification of Level 5 inventories.",
    next: "Count verifiers able to work outside the EU, by territory and lead time.", note: "capability documented, capacity constraint confirmed." },
  { code: "09.01", setting: "OGMP 2.0 Level 5 vs EU MR Art. 12", event: "2026-11-10", src: ["longpath-jonah-l5", "longpath-l5-white-paper", "R40"],
    observed: "Apparent discrepancy: OIES (R40) reports that OGMP recommends complementing continuous monitoring with other methods for site-level measurement, whereas LongPath states that UNEP accepted Jonah's RY2025 Level 5 with continuous monitoring alone.",
    next: "Ask UNEP/IMEO whether continuous monitoring alone is accepted for Level 5 and under which conditions.", note: "discrepancy recorded for clarification." },
  { code: "09.04", setting: "Non-EU verifier vs Arts 8–9", event: "2026-11-01", src: ["clean-annual-report-2026-27"],
    observed: "First named case for assessment: ERM CVS limited assurance (ISAE 3000) on Cheniere's Level 5 inventory.",
    next: "Assess this verifier's accreditation, independence and scope against Arts 8–9.", note: "case added to the first assessment." },
  { code: "11.02", setting: "Alternative LDAR approval", event: "2026-11-17", src: ["epa-matm-register", "R51"],
    observed: "US EPA has a public approval procedure for alternative detection methods (approvals numbered MATM-001 to MATM-022 since Jan 2025, e.g. LongPath MATM-005, Sensirion MATM-009, GHGSat MATM-019, Distran MATM-022), each with a detection threshold; operators deploy continuous monitoring at scale (R51).",
    next: "Obtain an EU competent authority position on an alternative method under Art. 14.", note: "strengthened by a regulatory precedent outside the EU." },
  { code: "13.03", setting: "Verified closure and recurrence", event: "2026-11-23", src: ["longpath-l5-white-paper"],
    observed: "No documented repair and recurrence results in the new sources; one supplier reports fewer large-emission events after deployment (its own KPIs).",
    next: "Obtain documented repair closures and recurrence rates from one operator.", note: "pending documented results." },
];

const RANK: Record<string, number> = { open: 1, candidate_solutions: 2, under_validation: 3, partially_resolved: 4, resolved: 5 };
/** movement note: raised (from → to, owner decision) or kept (never lowered) */
const noteFor = (r: Review, from: string | undefined, to: string, raised: boolean) => `${MARKER} ${raised
  ? `${from ?? "not assessed"} → ${to} (owner decision, industry review 14 Dec 2026): ${r.note}`
  : `Status kept${r.raiseTo ? ` (already ${to}; not lowered)` : ""}: ${r.note}`}`;

export async function industryReview(connectionString: string, commit: boolean, PERIOD = "2026-12") {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const exists = async (type: string, key: string) => (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0]?.id;
    const record = async (type: string, key: string | null, status: string) => {
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`, [id, type, SYSTEM, key, status]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return id;
    };

    // 1. sources
    const ids = new Map<string, { id: string; code: string; uri: string }>();
    for (const s of SOURCES) {
      const key = `${K}|source|og|${s.slug}`;
      let id = await exists("sources", key);
      if (!id) {
        const dup = (await c.query<{ id: string; code: string }>("select id, code from app.sources where workspace = 'og' and uri = $1", [s.uri])).rows[0];
        if (dup) { ids.set(s.slug, { ...dup, uri: s.uri }); report.push(`reused  source ${dup.code} (same URL)`); continue; }
        id = await record("sources", key, "draft");
        let code = "";
        do code = (await c.query<{ c: string }>("select app.next_code('R', 2, '') as c")).rows[0].c;
        while ((await c.query("select 1 from app.sources where code = $1", [code])).rowCount);
        await c.query(`insert into app.sources(id, code, workspace, title, authors_publisher, source_type, edition_text, publication_date, publication_date_precision, uri, is_public_source, limitations)
          values ($1,$2,'og',$3,$4,$5,$6,$7,$8,$9,true,$10)`, [id, code, s.title, s.publisher, s.type, s.edition, s.date, s.precision, s.uri, s.limitations]);
        report.push(`created source ${code} ${s.title.slice(0, 70)}`);
      }
      ids.set(s.slug, { id, code: (await c.query<{ code: string }>("select code from app.sources where id = $1", [id])).rows[0].code, uri: s.uri });
    }

    // 2. question → source links (Submitted)
    const question = async (code: string) => (await c.query<{ id: string; title: string }>("select id, title from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = 'v03' and active", [code])).rows[0];
    let created = 0;
    for (const [code, slug, context] of LINKS) {
      const s = ids.get(slug);
      const q = await question(code);
      if (!s || !q) { report.push(`UNMAPPED ${code} ← ${slug}: question or source not found`); continue; }
      const key = `${K}|link|og|${code}|${slug}`;
      if (await exists("sub_issue_sources", key)) continue;
      if ((await c.query("select 1 from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [q.id, s.id])).rowCount) { report.push(`kept    ${code} ← ${s.code} (already linked)`); continue; }
      const id = await record("sub_issue_sources", key, "submitted");
      await c.query("insert into app.sub_issue_sources(id, sub_issue_id, source_id, context) values ($1,$2,$3,$4)", [id, q.id, s.id, `Proposed link (${REVIEW_DATE}), to validate: ${context}`]);
      report.push(`linked  ${code} (${q.title}) ← ${s.code}`);
      created++;
    }
    report.push(`question → source links created: ${created}`);

    // 3. December 2026 reviews (draft month) — superseded by the taxonomy review D52 once applied (codes renumbered or removed)
    if ((await c.query("select 1 from app.removed_questions where workspace = 'og' and removed_on = '2026-12-14'")).rowCount) {
      report.push("kept    December reviews (taxonomy changed by D52: not re-applied)");
      await c.query(commit ? "commit" : "rollback");
      return { report, committed: commit };
    }
    const month = (await c.query<{ status: string }>("select status from app.review_months where workspace = 'og' and period = $1", [PERIOD])).rows[0];
    if (month?.status === "closed") throw new Error(`${PERIOD} is already closed: record dated corrections in the app instead.`);
    if (!month) {
      await c.query("insert into app.review_months(workspace, period, status, note) values ('og', $1, 'draft', $2)", [PERIOD, "Opened for the December review (industry review, D51)."]);
      report.push(`opened  ${PERIOD} (draft)`);
    }
    const codeOf = (ref: string) => ids.get(ref)?.code ?? ref;
    const urlOf = (ref: string) => ids.get(ref)?.uri;
    for (const r of REVIEWS) {
      const q = await question(r.code);
      if (!q) { report.push(`MISSING question ${r.code}`); continue; }
      const codes = r.src.map(codeOf);
      const urls = r.src.map(urlOf).filter((u): u is string => !!u);
      const cur = (await c.query<{ id: string; readiness: string | null; observed_milestone: string | null; source_ids: string | null; sources: string | null; movement_note: string | null }>(
        "select id, readiness, observed_milestone, source_ids, sources, movement_note from app.observations where period = $1 and sub_issue_id = $2 and is_current", [PERIOD, q.id])).rows[0];
      if (cur) {
        if ((cur.observed_milestone ?? "").includes(MARKER)) continue; // already completed
        const raise = r.raiseTo && (RANK[cur.readiness ?? ""] ?? 0) < RANK[r.raiseTo];
        const join = (a: string | null, b: string[], sep: string) => [...new Set([...(a ? a.split(sep).map((x) => x.trim()).filter(Boolean) : []), ...b])].join(sep);
        await c.query(`update app.observations set observed_milestone = $2, source_ids = $3, sources = $4, movement_note = $5, readiness = $6 where id = $1`, [
          cur.id, `${cur.observed_milestone ? `${cur.observed_milestone}\n` : ""}${MARKER} ${r.observed}`, join(cur.source_ids, codes, " "), join(cur.sources, urls, "\n") || null,
          `${cur.movement_note ? `${cur.movement_note}\n` : ""}${noteFor(r, cur.readiness ?? undefined, raise ? r.raiseTo! : cur.readiness ?? "", !!raise)}`, raise ? r.raiseTo : cur.readiness]);
        await c.query("update app.records set locally_modified = true, updated_at = now() where id = $1", [cur.id]);
        report.push(`completed December review of ${r.code}${raise ? ` (${cur.readiness} → ${r.raiseTo})` : ` (status ${cur.readiness} kept)`}`);
        continue;
      }
      const prev = (await c.query<{ readiness: string }>(
        "select readiness from app.observations where sub_issue_id = $1 and period < $2 and is_current and readiness is not null order by period desc limit 1", [q.id, PERIOD])).rows[0]?.readiness;
      const raise = r.raiseTo && (RANK[prev ?? ""] ?? 0) < RANK[r.raiseTo];
      const readiness = raise ? r.raiseTo! : prev;
      if (!readiness || !RANK[readiness]) { report.push(`SKIPPED ${r.code}: no earlier status to keep`); continue; }
      const id = await record("observations", null, "draft");
      await c.query(`insert into app.observations(id, period, sub_issue_id, workspace, readiness, setting, observed_milestone, next_milestone, change_kind, event_date, source_ids, sources, review_date, movement_note)
        values ($1,$2,$3,'og',$4,$5,$6,$7,'event',$8,$9,$10,$11,$12)`,
        [id, PERIOD, q.id, readiness, r.setting, `${MARKER} ${r.observed}`, r.next, r.event, codes.join(" "), urls.join("\n") || null, REVIEW_DATE,
          noteFor(r, prev, readiness, !!raise)]);
      report.push(`reviewed ${r.code} → ${readiness}${raise ? ` (raised from ${prev ?? "not assessed"})` : " (kept)"} (draft)`);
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

if (process.argv[1] && process.argv[1].endsWith("industry-2026-12.ts")) {
  industryReview(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted. Validate the links in Review → Proposals to validate; check the reviews in Monthly review → 2026-12." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
