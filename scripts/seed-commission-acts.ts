/**
 * Initialises the "Commission implementing acts" view in the oil & gas workspace (idempotent: a second run reuses the
 * same records). Question references are resolved against the ACTIVE oil & gas questions in the database; anything not
 * found is reported, never created.
 *   npx tsx scripts/seed-commission-acts.ts            (dry-run: report only)
 *   npx tsx scripts/seed-commission-acts.ts --commit
 */
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();
const SYSTEM = "00000000-0000-0000-0000-000000000001";
const KEY = (s: string) => `acts|${s}`;

type Instrument = {
  key: string; code: string; title: string; instrument_kind: string; text_status: string; status: string; scope_kind?: string;
  legal_basis?: string; version_text?: string; authority?: string; due_date?: string; effective_date?: string; official_url?: string;
  decision_expected?: string; notes?: string; parent?: string;
  events?: { kind: string; date?: string; date_status: string; source_url?: string; note: string }[];
  questions?: { code: string; rationale: string }[];
  deadlines?: Deadline[];
};
type Deadline = { article: string; short?: string; obligation: string; party: string; date: string; previous?: string; recurrence?: string; note?: string };
type Case = { key: string; code: string; title: string; question: string; description?: string; unfavourable: string; acts: { act: string; state: string; note: string }[] };

const AGREED_URL = "https://data.consilium.europa.eu/doc/document/ST-16229-2026-INIT/en/pdf";
const NOT_CHECKED = "Previous date not checked against the 2024 text.";
const AGREED = "Agreed text of the targeted amendment (Council doc. ST 16229/2026); article numbers to be checked against the text published in the Official Journal.";

export const INSTRUMENTS: Instrument[] = [
  {
    key: "reg-2024-1787", code: "IA-001", title: "Regulation (EU) 2024/1787 on methane emissions reduction in the energy sector (law in force)",
    instrument_kind: "legislative_act", text_status: "in_force", status: "in_force", authority: "European Parliament and Council",
    legal_basis: "Regulation (EU) 2024/1787, incl. Arts 8–9 (verification), 28 (importer requirements), 32", version_text: "OJ version as in force",
    official_url: "https://eur-lex.europa.eu/eli/reg/2024/1787/oj",
    notes: "Law in force. Kept separate from the agreed amendment and from the future acts it will empower.",
  },
  {
    key: "amendment-2026-0325", code: "IA-002", title: "Targeted amendment of Regulation (EU) 2024/1787 — procedure 2026/0325(COD) (agreed text, not yet adopted)",
    instrument_kind: "legislative_act", text_status: "agreed_text", status: "in_preparation", parent: "reg-2024-1787",
    authority: "European Parliament and Council", legal_basis: "Procedure 2026/0325(COD)", version_text: "Agreed text ST 16229/2026",
    official_url: "https://data.consilium.europa.eu/doc/document/ST-16229-2026-INIT/en/pdf",
    notes: "Agreed (compromise) text. It provides for the implementing acts below, due by 31 December 2027. Not law until published in the Official Journal.",
    events: [
      { kind: "parliament_position", date: "2026-11-26", date_status: "actual", source_url: "https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2026%2F0325%28COD%29", note: "European Parliament position at first reading." },
      { kind: "council_adoption", date: "2026-12-11", date_status: "provisional", source_url: "https://data.consilium.europa.eu/doc/document/CM-5244-2026-INIT/en/pdf", note: "Listed on a provisional Council agenda (situation at 30 Nov 2026)." },
      { kind: "oj_publication", date_status: "planned", note: "Date not known. Check the Official Journal before changing any binding date." },
      { kind: "agreement", date: "2026-11-19", date_status: "actual", source_url: "https://energy.ec.europa.eu/topics/carbon-management-and-fossil-fuels/methane-emissions_en", note: "Provisional agreement between Parliament and Council: certain requirements postponed by 2 years." },
      { kind: "other", date: "2026-11-20", date_status: "actual", source_url: AGREED_URL, note: "Permanent Representatives Committee (Coreper) endorsed the final compromise text (ST 16229/26)." },
      { kind: "other", date: "2026-11-23", date_status: "actual", source_url: "https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2026%2F0325%28COD%29", note: "ITRE/ENVI committee approval of the text agreed in interinstitutional negotiations." },
    ],
    // dates as written in the agreed text ST 16229/26; previous dates only where the text itself states them (recitals 2, 3, 9)
    deadlines: [
      { article: "Art. 12(2)(a)", short: "EU operators: source-level report (operated)", party: "operators", date: "2026-02-05", recurrence: "and by 5 Feb 2027 and 5 Feb 2028",
        obligation: "Operators in the EU: report source-level methane emissions, operated assets." },
      { article: "Art. 12(2)(b)", short: "EU operators: source-level report (non-operated)", party: "operators", date: "2027-02-05", recurrence: "and by 5 Feb 2028 and 5 Feb 2029",
        obligation: "Operators in the EU: report source-level methane emissions, non-operated assets not reported under (a)." },
      { article: "Art. 12(3)(a)", short: "EU operators: verified site-level report", party: "operators", date: "2029-02-05", recurrence: "then every year by 31 May", note: NOT_CHECKED,
        obligation: "Operators in the EU: source-level report complemented by site-level measurements, assessed by a verifier, operated assets." },
      { article: "Art. 12(3)(b)", short: "Non-operated assets: verified site-level report", party: "operators", date: "2030-08-05", recurrence: "then every year by 31 May", note: NOT_CHECKED,
        obligation: "Operators in the EU: source-level report complemented by site-level measurements, assessed by a verifier, non-operated assets." },
      { article: "Art. 28(1)", short: "Importers: equivalent MRV", party: "importers", date: "2030-05-31", previous: "2027-01-01", recurrence: "then every year",
        note: "The first report covers supply in calendar year 2029 (reported in the press as '1 January 2029').",
        obligation: "Importers: demonstrate and report that contracts concluded or renewed on or after 4 Aug 2024 cover only fuel subject to MRV equivalent at producer level." },
      { article: "Art. 28(2)", short: "Importers: efforts on older contracts", party: "importers", date: "2030-05-31", recurrence: "then every year", note: NOT_CHECKED,
        obligation: "Importers: report the results of their efforts for contracts concluded before 4 Aug 2024, with justification in case of failure." },
      { article: "Art. 28(3)", short: "Commission implementing acts", party: "commission", date: "2027-12-31",
        obligation: "Commission: implementing act defining methods to transfer methane-emissions information from producer to importer (advisory procedure)." },
      { article: "Art. 28(5)", short: "Commission implementing acts", party: "commission", date: "2027-12-31",
        obligation: "Commission: implementing act defining the criteria of sufficiently robust (equivalent) verification (advisory procedure)." },
      { article: "Art. 28(6)", short: "Commission implementing acts", party: "commission", date: "2027-12-31", note: NOT_CHECKED,
        obligation: "Commission: implementing act on the procedure and evidence for third-country equivalence (examination procedure)." },
      { article: "Art. 29(1)", short: "Methane-intensity report", party: "union_producers_importers", date: "2030-08-05", previous: "2028-08-05", recurrence: "then every year by 31 May",
        obligation: "EU producers and importers: report the methane intensity of crude oil, natural gas and coal placed on the EU market." },
      { article: "Art. 29(2)", short: "Maximum methane-intensity values", party: "union_producers_importers", date: "2031-08-05", previous: "2030-08-05", recurrence: "then every year by 31 May",
        note: "Applies to supply contracts concluded or renewed after 5 Aug 2030.",
        obligation: "EU producers and importers: demonstrate that methane intensity is below the maximum values set under Art. 29(6)." },
      { article: "Art. 36(1)", short: "Commission review report", party: "commission", date: "2028-01-01", previous: "2028-01-01", recurrence: "then every 5 years",
        note: "Date unchanged; the content of the first report is widened (verifiers, compliance solutions, equivalence).",
        obligation: "Commission: report to Parliament and Council on the application of the Regulation." },
    ],
    questions: [{ code: "16.02", rationale: "Application dates and transition depend on the final adopted text." }],
  },
  {
    key: "ia-information-transfer", code: "IA-003", title: "Implementing act: transfer of information from producers to importers",
    instrument_kind: "implementing_act", text_status: "future_act", status: "expected", parent: "amendment-2026-0325", authority: "European Commission",
    legal_basis: AGREED, version_text: "Agreed text, Nov 2026", due_date: "2027-12-31",
    decision_expected: "What information must pass from the producer to the importer — content, format, evidence and timing — so that the importer can document the MRV status of the volumes it places on the EU market?",
    questions: [
      { code: "02.01", rationale: "Minimum data package and provenance." }, { code: "02.03", rationale: "Data transfer across intermediaries." },
      { code: "03.01", rationale: "Chain of title linking documented production to imported volumes." }, { code: "16.02", rationale: "Due date and transition." },
    ],
  },
  {
    key: "ia-robust-verification", code: "IA-004", title: "Implementing act: criteria for sufficiently robust verification",
    instrument_kind: "implementing_act", text_status: "future_act", status: "expected", parent: "amendment-2026-0325", authority: "European Commission",
    legal_basis: AGREED, version_text: "Agreed text, Nov 2026", due_date: "2027-12-31",
    decision_expected: "Which verification — protocol and version, accreditation body, accredited entity and scope, geography, independence, supervision of local teams — is sufficiently robust, i.e. equivalent to Articles 8 and 9, for producers outside the EU?",
    questions: [
      { code: "07.01", rationale: "Verifier competence and capacity." }, { code: "07.02", rationale: "Accreditation, independence and cross-border oversight." },
      { code: "07.03", rationale: "Verification statement and acceptance." }, { code: "09.01", rationale: "Producer-level MRV crosswalk incl. verification." },
      { code: "09.04", rationale: "Independent verification and accreditation equivalence." }, { code: "14.02", rationale: "Validation of a specific compliance solution." },
      { code: "16.02", rationale: "Due date and transition." },
    ],
  },
  {
    key: "ia-equivalence-procedure", code: "IA-005", title: "Implementing act: procedure and evidence for third-country equivalence",
    instrument_kind: "implementing_act", text_status: "future_act", status: "expected", scope_kind: "country_procedure", parent: "amendment-2026-0325",
    authority: "European Commission", legal_basis: AGREED, version_text: "Agreed text, Nov 2026", due_date: "2027-12-31",
    decision_expected: "Which procedure and which evidence lead to recognising a third country's MRV as equivalent? This is the procedure only: any later decision on a given country is a separate instrument.",
    questions: [
      { code: "15.01", rationale: "Third-country legal recognition process." }, { code: "15.02", rationale: "Evidence of equivalence and enforcement." },
      { code: "15.03", rationale: "Cooperation and recognition scope." }, { code: "16.02", rationale: "Due date and transition." },
    ],
  },
];

export const CASES: Case[] = [
  {
    key: "case-gold-producer", code: "CASE-001", title: "Gold-status producer with assets reporting at different levels",
    question: "Which documents reach the MRV threshold, and which independent attestation must be attached?",
    unfavourable: "Record it if some assets do not reach the threshold, or if asset-level data cannot be obtained.",
    acts: [{ act: "ia-robust-verification", state: "missing_document", note: "No anonymised producer dossier yet." },
      { act: "ia-information-transfer", state: "missing_document", note: "Which documents the producer passes to the importer." }],
  },
  {
    key: "case-lng-cargo", code: "CASE-002", title: "One LNG cargo examined as direct link, Trace & Claim and unbundled certificate",
    question: "Which quantities are attributable under each route, which double claims would be detected, and what is known about additional abatement?",
    unfavourable: "Record it if quantities cannot be attributed, a double claim is not detectable, or data access is refused.",
    acts: [{ act: "ia-information-transfer", state: "missing_document", note: "No cargo dossier yet (production, period, title, volume, beneficiary, double-claim control)." }],
  },
  {
    key: "case-verifier-producer-country", code: "CASE-003", title: "Existing GHG verifier working in a producer country",
    question: "Which extension of accreditation scope and which supervision of the local team would be sufficient?",
    unfavourable: "Record it if no dated scope can be obtained or the verifier cannot commit a team, territory or lead time.",
    acts: [{ act: "ia-robust-verification", state: "missing_document", note: "Two dated accreditation scopes and one mission response needed." }],
  },
];

export async function seedCommissionActs(connectionString: string, commit: boolean) {
  const c = new Client({ connectionString });
  await c.connect();
  const report: string[] = [];
  const unresolved: string[] = [];
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [SYSTEM]);
    const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
    const record = async (type: string, key: string | null): Promise<{ id: string; created: boolean }> => {
      if (key) {
        const ex = (await c.query<{ id: string }>("select id from app.records where record_type = $1 and import_key = $2", [type, key])).rows[0];
        if (ex) return { id: ex.id, created: false };
      }
      const id = crypto.randomUUID();
      await c.query("insert into app.records(id, record_type, owner_user_id, created_by, updated_by, import_key) values ($1,$2,$3,$3,$3,$4)", [id, type, SYSTEM, key]);
      for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, SYSTEM]);
      return { id, created: true };
    };
    const ids = new Map<string, string>();
    for (const ins of INSTRUMENTS) {
      const r = await record("legal_instruments", KEY(ins.key));
      ids.set(ins.key, r.id);
      if (r.created) {
        await c.query(`insert into app.legal_instruments(id, code, workspace, title, instrument_kind, text_status, status, scope_kind, legal_basis, version_text, authority,
            due_date, effective_date, official_url, decision_expected, notes, parent_id) values ($1,$2,'og',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [r.id, ins.code, ins.title, ins.instrument_kind, ins.text_status, ins.status, ins.scope_kind ?? "general", ins.legal_basis ?? null, ins.version_text ?? null,
            ins.authority ?? null, ins.due_date ?? null, ins.effective_date ?? null, ins.official_url ?? null, ins.decision_expected ?? null, ins.notes ?? null,
            ins.parent ? ids.get(ins.parent) : null]);
        report.push(`created ${ins.code} ${ins.title}`);
      } else report.push(`kept    ${ins.code} (already present; not overwritten)`);
      for (const [n, ev] of (ins.events ?? []).entries()) {
        const e = await record("instrument_events", KEY(`${ins.key}|event|${n}`));
        if (e.created) await c.query("insert into app.instrument_events(id, instrument_id, event_kind, event_date, date_status, source_url, note) values ($1,$2,$3,$4,$5,$6,$7)",
          [e.id, r.id, ev.kind, ev.date ?? null, ev.date_status, ev.source_url ?? null, ev.note]);
      }
      let newDeadlines = 0;
      for (const d of ins.deadlines ?? []) {
        const e = await record("instrument_deadlines", KEY(`${ins.key}|deadline|${d.article}`));
        if (!e.created) continue;
        newDeadlines++;
        await c.query(`insert into app.instrument_deadlines(id, instrument_id, article, obligation, obligated_party, deadline_date, previous_date, recurrence, legal_status, source_url, note, short_title)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [e.id, r.id, d.article, d.obligation, d.party, d.date, d.previous ?? null, d.recurrence ?? null,
          ins.text_status === "in_force" ? "in_force" : "agreed_text", AGREED_URL, d.note ?? null, d.short ?? null]);
      }
      if (newDeadlines) report.push(`created ${newDeadlines} deadline(s) on ${ins.code}`);
      for (const q of ins.questions ?? []) {
        const sub = (await c.query<{ id: string }>("select id from app.sub_issues where code = $1 and workspace = 'og' and taxonomy_version = 'v03' and active", [q.code])).rows[0];
        if (!sub) { unresolved.push(`${ins.code}: question ${q.code} not found among active oil & gas questions`); continue; }
        const l = await record("instrument_questions", KEY(`${ins.key}|q|${q.code}`));
        if (l.created) await c.query("insert into app.instrument_questions(id, instrument_id, sub_issue_id, rationale) values ($1,$2,$3,$4)", [l.id, r.id, sub.id, q.rationale]);
      }
    }
    for (const cs of CASES) {
      const r = await record("commission_cases", KEY(cs.key));
      if (r.created) {
        await c.query(`insert into app.commission_cases(id, code, workspace, title, question_to_commission, description, status, unfavourable_outcome)
          values ($1,$2,'og',$3,$4,$5,'proposed',$6)`, [r.id, cs.code, cs.title, cs.question, cs.description ?? null, cs.unfavourable]);
        report.push(`created ${cs.code} ${cs.title} (status: proposed)`);
      } else report.push(`kept    ${cs.code} (already present; not overwritten)`);
      for (const a of cs.acts) {
        const l = await record("instrument_cases", KEY(`${cs.key}|${a.act}`));
        if (l.created) await c.query("insert into app.instrument_cases(id, instrument_id, case_id, evidence_state, note) values ($1,$2,$3,$4,$5)", [l.id, ids.get(a.act), r.id, a.state, a.note]);
      }
    }
    // keep code counters ahead of the seeded codes
    for (const [prefix, table] of [["IA", "legal_instruments"], ["CASE", "commission_cases"]]) {
      await c.query(`insert into app.code_counters(prefix, next_value) select $1, coalesce(max(substring(code from '[0-9]+$')::int), 0) + 1 from app.${table}
        on conflict (prefix) do update set next_value = greatest(app.code_counters.next_value, excluded.next_value)`, [prefix]);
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

if (process.argv[1] && process.argv[1].endsWith("seed-commission-acts.ts")) {
  seedCommissionActs(process.env.DATABASE_OWNER_URL!, process.argv.includes("--commit")).then((r) => {
    console.log(r.report.join("\n"));
    console.log(r.unresolved.length ? `\nUnresolved references:\n${r.unresolved.join("\n")}` : "\nAll question references resolved.");
    console.log(r.committed ? "\nCommitted." : "\nDry-run only. Re-run with --commit to apply.");
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
