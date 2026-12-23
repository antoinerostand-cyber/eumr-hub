/**
 * December 2026 sources (D48, owner-selected 9 Dec 2026 from an external analyst's brief; only what is new).
 * Each source was read before recording (Council PDFs, CATF, Esders, Commission minutes, News Tank public excerpt);
 * the OIES note (R40, already held) was confirmed by the owner. No status changes; links are recorded as
 * Submitted (to validate) with their context; nothing is turned into a pilot (Pokrok is one site, two vents).
 *  1. amendment procedure: PE-CONS 71/26 (2 Dec) and the I/A item note ST 16688/26 (4 Dec), as sources (both
 *     workspaces) and dated events of IA-002; their dates match ST 16229/26, so no deadline changes;
 *  2. R40: canonical URL, and links to 02.03, 07.01, 07.02, 09.01, 15.01 (not 09.04: general context only);
 *  3. coal: CATF/Ember/CDE field observation at Pokrok → C06.01, C10.02 (follow-up needs on C10.01, C11.02);
 *     CATF/CCAC Fossil Fuel Regulatory Programme (Indonesia, coal) → C18.01;
 *  4. oil & gas: same programme (Ecuador; Indonesia oil & gas) → 09.02, 15.01 as background (15.02 until D53); Esders technical note
 *     (supplier, commercial provenance) → 06.01, 11.01;
 *  5. stakeholder sources without question links: Commission minutes with IIGCC (1 Dec) and TotalEnergies (3 Dec, two
 *     meetings), News Tank interview of L. Pilsner, EDF Europe (1 Dec, public excerpt only).
 *  6. (D49, owner request 14 Dec 2026) ExxonMobil Permian continuous-monitoring announcement (9 Dec 2026, operator
 *     communication, read from the text supplied by the owner) as R51 → 11.02, 13.01, 09.01.
 * Idempotent: every row has an import key; a link removed on review is not re-created.
 *   npx tsx scripts/sources-2026-12-december.ts            (dry-run)
 *   npx tsx scripts/sources-2026-12-december.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const K = "dec2026";

type Src = {
  slug: string; ws: "og" | "coal"; code?: string; title: string; publisher: string; type: string; edition: string; date: string;
  precision: "day" | "month"; uri: string; ident?: string; limitations: string;
};
const PECONS = "https://data.consilium.europa.eu/doc/document/PE-71-2026-INIT/en/pdf";
const IANOTE = "https://data.consilium.europa.eu/doc/document/ST-16688-2026-INIT/en/pdf";
const FFRP = "https://www.catf.us/2026/12/ecuador-indonesia-join-fossil-fuel-regulatory-programme-strengthen-regulatory-implementation-monitoring-reporting-verification-energy-sectors/";
export const OIES_URL = "https://www.oxfordenergy.org/wpcms/wp-content/uploads/2026/12/Comment-Postponing-EU-Methane-Requirements.pdf";

export const SOURCES: Src[] = [
  ...(["og", "coal"] as const).flatMap((ws) => [
    { slug: "pe-cons-71-26", ws, code: ws === "coal" ? "PECONS" : undefined, title: "PE-CONS 71/26 — Regulation amending Regulation (EU) 2024/1787 as regards the postponement of certain obligations (text for adoption)",
      publisher: "European Parliament and Council", type: "Legislative act (text for adoption)", edition: "2 December 2026", date: "2026-12-02", precision: "day" as const, uri: PECONS, ident: "PE-CONS 71/26",
      limitations: "Text approved by Parliament on 26 Nov 2026 (first reading) and prepared for Council adoption; dates identical to the agreed text ST 16229/26. Not law until adopted, signed and published in the Official Journal." },
    { slug: "st-16688-26", ws, code: ws === "coal" ? "IANOTE" : undefined, title: "ST 16688/26 — 'I/A' item note: adoption of the legislative act amending Regulation (EU) 2024/1787",
      publisher: "General Secretariat of the Council", type: "Procedural note", edition: "4 December 2026", date: "2026-12-04", precision: "day" as const, uri: IANOTE, ident: "ST 16688/26",
      limitations: "Procedural step: asks Coreper to confirm and the Council to approve Parliament's position (PE-CONS 71/26) as an 'A' item, Spain voting against, Belgium and Luxembourg abstaining, with a derogation from the eight-week period. Records no adoption." },
  ]),
  { slug: "catf-pokrok", ws: "coal", code: "POKROK", title: "What methane leaks at an abandoned coal mine in Czechia mean for the EU",
    publisher: "Clean Air Task Force (T. Humann-Guilleminot, F. Ruiz), with Ember and the Centre for Transport and Energy (CDE)", type: "Independent field observation", edition: "4 December 2026", date: "2026-12-04", precision: "day",
    uri: "https://www.catf.us/2026/12/what-methane-leaks-abandoned-coal-mine-czechia-mean-eu/",
    limitations: "One site: former Pokrok mine, Petřvald (Czechia), last coal extracted 28 Feb 1998, shafts sealed 2000–2001. Observed 20 Sep 2026: continuous plumes from the two vent stacks (former downcast and upcast shafts) for at least one hour, optical gas imaging (OGI) only — qualitative, no annual mass. High barometric pressure that morning. Not a pilot." },
  { slug: "ffrp-indonesia-coal", ws: "coal", code: "FFRP-ID", title: "Ecuador and Indonesia join the Fossil Fuel Regulatory Programme (Indonesia, coal)",
    publisher: "Clean Air Task Force and Climate and Clean Air Coalition", type: "Regulatory assistance programme", edition: "7 December 2026", date: "2026-12-07", precision: "day", uri: FFRP,
    limitations: "Programme announcement: work with tekMIRA (Directorate General of Minerals and Coal) and the Ministry of Energy and Mineral Resources to move from basic estimates to measurement-based Tier 2 reporting, national emission factors and MRV. An objective, not an issued regulation or dataset." },
  { slug: "ffrp-ecuador-indonesia-og", ws: "og", title: "Ecuador and Indonesia join the Fossil Fuel Regulatory Programme",
    publisher: "Clean Air Task Force and Climate and Clean Air Coalition", type: "Regulatory assistance programme", edition: "7 December 2026", date: "2026-12-07", precision: "day", uri: FFRP,
    limitations: "Programme announcement. Ecuador: ARCH and the Ministry of Environment and Energy, to develop, publish and implement methane regulations for hydrocarbons. Indonesia: Directorate General of Oil and Gas, to strengthen the oil and gas GHG inventory and MRV. No regulation issued yet." },
  { slug: "esders-ldar-level5", ws: "og", title: "Methane emissions measurement in gas networks: From LDAR to OGMP 2.0 Level 5",
    publisher: "Esders GmbH (A. Emme) — equipment supplier", type: "Supplier technical note (commercial provenance)", edition: "4 December 2026", date: "2026-12-04", precision: "day",
    uri: "https://www.esders.com/2026/12/from-ldar-to-level-5-methane-emissions-from-gas-networks/",
    limitations: "Commercial blog of a measurement-equipment supplier (gas networks, Germany: DVGW rules). Distinguishes Art. 14 LDAR (repair thresholds and deadlines; no annual emissions balance) from Art. 12 MRV (annual quantification, source/site measurement, reconciliation, verification). Not evidence of a verified deployment." },
  { slug: "ec-minutes-iigcc", ws: "og", title: "Commission meeting with the Institutional Investors Group on Climate Change (IIGCC) — minutes",
    publisher: "European Commission (B. Yordi, Director)", type: "Meeting minutes (Transparency Register)", edition: "1 December 2026", date: "2026-12-01", precision: "day",
    uri: "https://ec.europa.eu/transparency-initiative/meetings/data/meetings/a7e3963f-1e7d-46c6-8d00-2114a9abb54d/minutes",
    limitations: "Videoconference. Subjects: energy security package, EU methane regulation, EU ETS, decarbonisation. Investors stressed regulatory stability for investment. No decision." },
  { slug: "ec-minutes-totalenergies-dirf", ws: "og", title: "Commission meeting with TotalEnergies (Directorate F) — minutes",
    publisher: "European Commission (B. Yordi, Director; M. Ciszewski, Head of Unit)", type: "Meeting minutes (Transparency Register)", edition: "3 December 2026", date: "2026-12-03", precision: "day",
    uri: "https://ec.europa.eu/transparency-initiative/meetings/data/meetings/d0cabf4e-86ca-4636-9d7a-acf1b08b4fa0/minutes",
    limitations: "Points raised include implementation of the Methane Regulation; conclusion: continue engagement on implementation. No pilot or approval evidenced." },
  { slug: "ec-minutes-totalenergies-dg", ws: "og", title: "DG ENER meeting with TotalEnergies (Director-General) — minutes",
    publisher: "European Commission (C. Gauer, Director-General, DG ENER)", type: "Meeting minutes (Transparency Register)", edition: "3 December 2026", date: "2026-12-03", precision: "day",
    uri: "https://ec.europa.eu/transparency-initiative/meetings/data/meetings/35ab6fdd-3b3d-4545-8e6b-d4e8ba6794e6/minutes",
    limitations: "Separate meeting, same company and day. Security of supply (Middle East crisis), implementation of the Methane Regulation, EU refining needs. No pilot or approval evidenced." },
  { slug: "newstank-pilsner", ws: "og", title: "Methane/EU: \"Now is the time for the industry to demonstrate its commitment\" (L. Pilsner, EDF Europe)",
    publisher: "News Tank Transitions — interview of Léa Pilsner, Director of Energy Policy, Environmental Defense Fund Europe", type: "Media interview", edition: "1 December 2026", date: "2026-12-01", precision: "day",
    uri: "https://transitions.newstank.eu/en/article/view/462832/methane-eu-now-is-time-for-industry-demonstrate-its-commitment-l-pilsner.html",
    limitations: "Public excerpt only (subscriber article). View attributed to the speaker. States Council adoption expected on 11 Dec 2026." },
  { slug: "exxonmobil-permian-continuous-monitoring", ws: "og", code: "R51", title: "Setting the standard in the Permian with a new methane monitoring milestone",
    publisher: "ExxonMobil (operator)", type: "Operator communication (company provenance)", edition: "9 December 2026", date: "2026-12-09", precision: "day",
    uri: "https://corporate.exxonmobil.com/locations/united-states/permian-basin/newsroom/2026/setting-the-standard-in-the-permian",
    limitations: "Company statement: continuous methane monitoring and detection on 100% of 'key operated sites' in the Permian (nearly 1,000; ~500 with fixed cameras, >4,000 sensors on ~500 others), network more than doubled in eight months; data routed to the Vantage centre (Spring, Texas), monitored 24/7. Key sites are selected on a risk basis (non-routine emission potential, proximity to sensitive areas), so not all sites. No detection threshold, annual mass quantification or independent verification is given; corporate methane intensity (>60% below 2016, 70–80% planned by end-2026) mixes measured and estimated data (API/Ipieca methods, uncertainty stated by the company). OGMP 2.0 Gold Standard claimed. Global upstream roll-out planned by 2028. Not an authority approval, not an EU compliance assessment, not a pilot." },
];

/** [workspace, question, source slug or existing code, context] */
export const LINKS: [string, string, string, string][] = [
  ["og", "02.03", "R40", "Direct: in a simple chain the importer must link imported gas to production covered by a verified report; in complex chains, uncertain which evidence from intermediaries the authority will accept. A real-cargo demonstration needs another record."],
  ["og", "07.01", "R40", "Partial: need for accredited verifiers able to work in third countries, distinct from the future act on equivalent verification criteria. A named body's accreditation certificate and scope are still needed."],
  ["og", "07.02", "R40", "Direct: how many verifiers can work outside the EU and whether importers can access them — an operational readiness test. Capacity by territory and lead time still to be quantified."],
  ["og", "09.01", "R40", "Detailed technical comparison of OGMP Levels 4–5 with Art. 12, e.g. a continuous system meeting performance requirements could satisfy site-level measurement in the amended text, whereas OGMP Level 5 recommends complementing it with other methods."],
  ["og", "15.01", "R40", "Institutional: Table 4 identifies the implementing act on country equivalence, due 31 Dec 2027; the dossier and its assessment remain open."],
  ["og", "09.02", "ffrp-ecuador-indonesia-og", "Background: Ecuador (ARCH) to develop hydrocarbon methane regulation; Indonesia to strengthen its oil and gas inventory. No regulation or dataset yet."],
  ["og", "15.01", "ffrp-ecuador-indonesia-og", /* was 15.02, whose content moved to 15.01 (D53) */ "Background: national MRV capacity building in two producer countries; evidence of equivalence would require the issued regulation and enforcement record."],
  ["og", "06.01", "esders-ldar-level5", "Supplier note: source-level quantification under Art. 12 is distinct from network leak inspections; LDAR gives no annual emissions balance."],
  ["og", "11.01", "esders-ldar-level5", "Supplier note summarising Art. 14 LDAR thresholds, repair and re-survey deadlines for gas networks (Germany, DVGW). Not a verified deployment."],
  ["coal", "C06.01", "catf-pokrok", "Independent observation at a named closed mine: two specific vent stacks emitting for at least one hour (OGI, 20 Sep 2026). Qualitative; no attribution of mass."],
  ["coal", "C10.02", "catf-pokrok", "Two emitting vents at a closed mine (Pokrok, closed 1998, within the 1954 cut-off); annual mass unknown. Next evidence: measurement-based annual estimate per vent and the monitoring response."],
  ["coal", "C10.01", "catf-pokrok", "Follow-up request: check that Pokrok and its two vents are in the national inventory (dated entry)."],
  ["coal", "C11.02", "catf-pokrok", "Follow-up request: responsible party and a costed, funded mitigation work order for the site; the source cites the Member State mitigation plans due in February 2027 as context."],
  ["og", "11.02", "exxonmobil-permian-continuous-monitoring", "Direct on technology: operator reports continuous monitoring (fixed cameras, >4,000 sensors) on ~1,000 risk-selected Permian sites. No approval by a competent authority as an alternative to periodic LDAR, and no detection threshold, is evidenced."],
  ["og", "13.01", "exxonmobil-permian-continuous-monitoring", "Partial: alerts centralised 24/7 at the Vantage centre with near real-time notification; how alerts are confirmed, ranked and closed is not described."],
  ["og", "09.01", "exxonmobil-permian-continuous-monitoring", "Context: OGMP 2.0 Gold Standard claimed by the operator; the page gives no detail on Level 5 reconciliation or on how it compares with EU requirements."],
  ["coal", "C18.01", "ffrp-indonesia-coal", "Indonesia: counterpart (tekMIRA) and work programme towards measurement-based Tier 2 reporting and national factors — an objective, not yet a country crosswalk."],
];

const EVENTS = [
  { slug: "pe-cons-71-26", kind: "other", date: "2026-12-02", url: PECONS, note: "PE-CONS 71/26: text of the act as approved by Parliament on 26 Nov 2026, prepared for Council adoption. Its dates match the agreed text ST 16229/26 (no deadline changes)." },
  { slug: "st-16688-26", kind: "other", date: "2026-12-04", url: IANOTE, note: "ST 16688/26 'I/A' item note: Coreper to confirm, Council to approve Parliament's position as an 'A' item (Spain against; Belgium and Luxembourg abstaining). No adoption yet." },
];

export async function decemberSources(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const exists = async (type: string, key: string) => (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0]?.id;
    const record = async (type: string, key: string, status: string) => {
      const id = crypto.randomUUID();
      await c.query(`insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key, review_status) values ($1,$2,$3,$3,$3,$4,$5)`, [id, type, SYSTEM, key, status]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return id;
    };

    // sources
    const ids = new Map<string, string>(); // `${ws}|${slug}` → source id
    for (const s of SOURCES) {
      const key = `${K}|source|${s.ws}|${s.slug}`;
      let id = await exists("sources", key);
      if (!id) {
        const dup = (await c.query<{ id: string; code: string }>("select id, code from app.sources where workspace = $1 and uri = $2", [s.ws, s.uri])).rows[0];
        if (dup) { ids.set(`${s.ws}|${s.slug}`, dup.id); report.push(`reused  ${s.ws} source ${dup.code} (same URL)`); continue; }
        id = await record("sources", key, "draft");
        const taken = async (x: string) => !!(await c.query("select 1 from app.sources where code = $1", [x])).rowCount;
        let code = s.code ?? "";
        if (code && (await taken(code))) throw new Error(`source code ${code} already used by another source`);
        if (!code) do code = (await c.query<{ c: string }>("select app.next_code('R', 2, '') as c")).rows[0].c; while (await taken(code));
        await c.query(`insert into app.sources(id, code, workspace, title, authors_publisher, source_type, edition_text, publication_date, publication_date_precision, uri, document_identifier, is_public_source, limitations)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12)`, [id, code, s.ws, s.title, s.publisher, s.type, s.edition, s.date, s.precision, s.uri, s.ident ?? null, s.limitations]);
        report.push(`created ${s.ws} source ${code} ${s.title.slice(0, 70)}`);
      }
      ids.set(`${s.ws}|${s.slug}`, id);
    }

    // R40: canonical URL
    // (public URL: the source becomes public and the URL replaces the reference note, as an import of that URL would give)
    const r40 = (await c.query<{ id: string; uri: string | null; is_public_source: boolean }>("select id, uri, is_public_source from app.sources where code = 'R40' and workspace = 'og'")).rows[0];
    if (!r40) report.push("MISSING source R40 (OIES): its links are skipped");
    else {
      ids.set("og|R40", r40.id);
      if (!r40.uri || (r40.uri === OIES_URL && !r40.is_public_source)) {
        await c.query("update app.sources set uri = $2, reference_note = null, is_public_source = true where id = $1", [r40.id, OIES_URL]);
        await c.query("update app.records set locally_modified = true where id = $1", [r40.id]);
        report.push("R40: canonical URL added");
      }
    }

    // question → source links (Submitted, to validate)
    let created = 0;
    for (const [ws, code, src, context] of LINKS) {
      const sid = ids.get(`${ws}|${src}`);
      const q = (await c.query<{ id: string; title: string }>("select id, title from app.sub_issues where workspace = $1 and code = $2 and taxonomy_version = 'v03' and active", [ws, code])).rows[0];
      if (!sid || !q) { report.push(`UNMAPPED ${ws} ${code} ← ${src}: question or source not found`); continue; }
      const key = `${K}|link|${ws}|${code}|${src}`;
      if (await exists("sub_issue_sources", key)) continue; // already recorded (or removed on review: never re-created)
      if ((await c.query("select 1 from app.sub_issue_sources where sub_issue_id = $1 and source_id = $2", [q.id, sid])).rowCount) { report.push(`kept    ${code} ← ${src} (already linked)`); continue; }
      const id = await record("sub_issue_sources", key, "submitted");
      await c.query("insert into app.sub_issue_sources(id, sub_issue_id, source_id, context) values ($1,$2,$3,$4)", [id, q.id, sid, `Proposed link (2026-12-09), to validate: ${context}`]);
      report.push(`linked  ${ws} ${code} (${q.title}) ← ${src}`);
      created++;
    }
    report.push(`question → source links created: ${created}`);

    // amendment procedure events (IA-002)
    const ia = (await c.query<{ id: string }>("select id from app.legal_instruments where code = 'IA-002'")).rows[0];
    for (const e of EVENTS) {
      const key = `${K}|event|${e.slug}`;
      if (!ia || (await exists("instrument_events", key))) continue;
      if ((await c.query("select 1 from app.instrument_events where instrument_id = $1 and source_url = $2", [ia.id, e.url])).rowCount) continue;
      const id = await record("instrument_events", key, "draft");
      await c.query("insert into app.instrument_events(id, instrument_id, event_kind, event_date, date_status, source_url, note) values ($1,$2,$3,$4,'actual',$5,$6)", [id, ia.id, e.kind, e.date, e.url, e.note]);
      report.push(`event   IA-002 ${e.date} ${e.note.slice(0, 60)}…`);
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

if (process.argv[1] && process.argv[1].endsWith("sources-2026-12-december.ts")) {
  decemberSources(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.committed ? "\nCommitted. Links are Submitted: validate or remove them in Review." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
