/**
 * Coal register profile (RP_EUMR_Coal_Implementation_Register_v01): imported into the separate workspace "coal".
 * - Issue Register (C01…) and Sub Issues (C01.01…) are the coal taxonomy (active questions, three per issue).
 * - Monthly History holds the monthly observations ("2026-11|C01.01").
 * - Stakeholder Roles link an organisation ID to an issue; Organisations, Sources, Solutions and Regulations are coal-only.
 * - Monthly Guide / Status Key must use the same stage and verdict codes as oil & gas; the coal wording of each
 *   decision rule is kept as a workspace note (the shared dictionaries are not changed).
 * - Legacy Crosswalk lists the oil & gas items that move to coal; the importer retires them from oil & gas (kept as history).
 * - Monthly Detail / Monthly Map are spreadsheet views; App Handoff is a proposal and is NOT applied.
 * Every import key starts with "coal|", so coal and oil & gas records can never be confused.
 */
import { parseReadiness, splitList } from "./parse";
import type { LogEntry, Planned, Severity, Vocab } from "./plan";
import type { RawRow, WorkbookData } from "./read";

export const COAL = "coal";
export type CutoverItem = { ogId: string; title: string | null; relationship: string; targets: string | null; retire: boolean };
export type CoalMeta = {
  workspace: "coal"; months: string[];
  verdictNotes: { stages: Record<string, string>; verdicts: Record<string, string> };
  briefing: { topic: string; text: string }[];
  cutover: CutoverItem[];
};

export function isCoalWorkbook(wb: WorkbookData): boolean {
  const ir = wb.sheets.get("Issue Register");
  return !!ir && ir.headers.includes("Workspace") && ir.rows.some((r) => String(r.values["Workspace"] ?? "").trim().toLowerCase() === COAL);
}

const isoDate = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  const s = String(v).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** "C02 C16", "C01–C06, C16" → canonical coal issue IDs; unknown tokens reported. */
export function parseCoalIssueIds(raw: string | null | undefined, canonical: string[]): { ids: string[]; unknown: string[] } {
  const ids: string[] = [];
  const unknown: string[] = [];
  const text = String(raw ?? "").replace(/\s*[–—-]\s*/g, "–");
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = tok.match(/^C(\d{2})–C?(\d{2})$/);
    if (range) {
      const lo = Number(range[1]), hi = Number(range[2]);
      const inRange = canonical.filter((c) => Number(c.slice(1)) >= lo && Number(c.slice(1)) <= hi);
      if (!canonical.includes(`C${range[1]}`) || !canonical.includes(`C${range[2]}`)) unknown.push(tok);
      else ids.push(...inRange);
      continue;
    }
    if (canonical.includes(tok)) ids.push(tok);
    else unknown.push(tok);
  }
  return { ids: [...new Set(ids)], unknown };
}

function changeKind(note: string | null): string {
  const n = (note ?? "").trim().toLowerCase();
  if (n === "" || n === "baseline") return "baseline";
  if (n.startsWith("no new evidence")) return "no_new_evidence";
  if (n.startsWith("editorial")) return "editorial";
  return "event";
}

export function buildCoalPlan(wb: WorkbookData, vocab: Vocab): { plan: Planned[]; log: LogEntry[]; rawRows: RawRow[]; counts: Record<string, number>; coal: CoalMeta } {
  const log: LogEntry[] = [];
  const plan: Planned[] = [];
  const rawRows: RawRow[] = [];
  const L = (severity: Severity, code: string, message: string, at?: RawRow, key?: string) => log.push({ severity, code, message, sheet: at?.sheet, row: at?.row, key });
  const rows = (n: string) => wb.sheets.get(n)?.rows ?? [];
  const S = (r: RawRow, h: string): string | null => (r.values[h] == null || String(r.values[h]).trim() === "" ? null : String(r.values[h]).trim());
  const K = (...parts: string[]) => [COAL, ...parts].join("|");
  const map = (vname: string, raw: string | null, at: RawRow, field: string) => {
    if (raw == null) return null;
    const code = vocab.mappings.get(vname)?.get(raw.trim());
    if (!code) L("error", "unrecognised_value", `${field}: value "${raw}" is not in vocabulary "${vname}"`, at);
    return code ?? null;
  };

  L("info", "workbook_profile", "Coal register: separate workspace \"coal\" (issues C01…, questions C01.01…); oil & gas records are not modified except the retirements listed in Legacy Crosswalk");
  const REQUIRED: Record<string, string[]> = {
    "Issue Register": ["Issue ID", "Issue title", "Lead community"],
    "Sub Issues": ["Sub-issue ID", "Parent ID", "Question"],
    "Monthly History": ["Period key (YYYY-MM|ID)", "Implementation code", "Full-test code"],
    "Stakeholder Roles": ["Issue ID", "Stakeholder role", "Organisation ID"],
    Organisations: ["Organisation ID", "Organisation / group"],
    Sources: ["Source ID", "Source title"],
  };
  for (const [name, cols] of Object.entries(REQUIRED)) {
    const s = wb.sheets.get(name);
    if (!s || s.headerRow === -1) { L("error", "missing_sheet", `Worksheet "${name}" not found or without header row`); continue; }
    for (const c of cols) if (!s.headers.includes(c)) L("error", "missing_column", `Worksheet "${name}": required column "${c}" not found`);
    rawRows.push(...s.rows);
  }
  for (const d of ["Monthly Map", "Monthly Detail"]) if (wb.sheets.has(d)) L("info", "derived_sheet_ignored", `${d} is a spreadsheet view (formulas, not executed); the app recalculates from records.`);
  if (wb.sheets.has("App Handoff")) L("info", "not_applied", "App Handoff contains proposals for the application; they are not applied (not validated).");

  const seen = (name: string, header: string) => {
    const ok = new Map<string, RawRow>();
    for (const r of rows(name)) {
      const id = S(r, header);
      if (!id) { L("error", "missing_required", `${name}: ${header} empty; row quarantined`, r); continue; }
      if (ok.has(id)) { L("error", "duplicate_id", `${name}: ${header} ${id} duplicated; row quarantined`, r, id); continue; }
      ok.set(id, r);
    }
    return ok;
  };

  // ---------------------------------------------------------------- sources (coal-local IDs)
  const sources = seen("Sources", "Source ID");
  for (const [code, r] of sources) {
    const url = S(r, "URL");
    const isUrl = !!url && /^https?:\/\//i.test(url);
    plan.push({
      type: "sources", key: K("src", code), sheet: r.sheet, row: r.row, raw: r.values,
      values: {
        code, title: S(r, "Source title") ?? code, issuer: S(r, "Issuer"), locator: S(r, "Locator / claim supported"), source_type: S(r, "Evidence type"),
        uri: isUrl ? url : null, reference_note: isUrl ? null : url, is_public_source: isUrl, review_date: isoDate(r.values["Review date"]),
        review_state: "to_confirm", workspace: COAL,
      },
    });
  }
  const srcList = (raw: string | null, at: RawRow, owner: string) => {
    const out: string[] = [];
    for (const s of splitList(raw, /[\s,;]+/)) {
      if (sources.has(s)) out.push(s);
      else L("warning", "missing_link", `${owner}: source ID "${s}" not found in Sources; kept as text, no link`, at, owner);
    }
    return [...new Set(out)];
  };

  // ---------------------------------------------------------------- issues
  const issues = seen("Issue Register", "Issue ID");
  const issueCodes: string[] = [];
  const issueCommunity = new Map<string, string>();
  for (const [code, r] of issues) {
    if (!/^C\d{2}$/.test(code)) { L("error", "invalid_id", `Coal issue ID "${code}" is not C + two digits; quarantined`, r, code); continue; }
    if ((S(r, "Workspace") ?? COAL).toLowerCase() !== COAL) { L("error", "wrong_workspace", `Issue ${code}: workspace "${S(r, "Workspace")}" is not coal`, r, code); continue; }
    const comm = map("community", S(r, "Lead community"), r, "Lead community");
    if (!comm) continue;
    issueCodes.push(code);
    issueCommunity.set(code, comm);
    plan.push({
      type: "issues", key: K(code), sheet: r.sheet, row: r.row, raw: r.values, refs: { lead_community_id: ["communities", comm] },
      values: { code, title: S(r, "Issue title") ?? code, definition: S(r, "Definition"), assessment_scope: S(r, "Scope / instrument"), workspace: COAL, readiness: "not_assessed" },
    });
  }

  // ---------------------------------------------------------------- questions (active taxonomy of the coal workspace)
  const subs = seen("Sub Issues", "Sub-issue ID");
  const perIssue = new Map<string, number>();
  for (const [code, r] of subs) {
    const parent = S(r, "Parent ID");
    if (!parent || !issueCodes.includes(parent)) { L("error", "invalid_parent", `Question ${code}: parent "${parent}" not found`, r, code); subs.delete(code); continue; }
    if (!code.startsWith(parent + ".") || !/^C\d{2}\.\d{2}$/.test(code)) L("warning", "id_parent_mismatch", `Question ${code} does not follow "${parent}.nn"`, r, code);
    const comm = map("community", S(r, "Lead community"), r, "Lead community");
    if (comm && comm !== issueCommunity.get(parent)) L("warning", "community_mismatch", `Question ${code}: community differs from parent ${parent}`, r, code);
    const verdict = S(r, "Baseline full-test code");
    if (verdict && !["NA", "N1", "A2", "T3", "D4", "E5"].includes(verdict)) L("error", "unknown_code", `Question ${code}: full-test code "${verdict}" unknown`, r, code);
    perIssue.set(parent, (perIssue.get(parent) ?? 0) + 1);
    plan.push({
      type: "sub_issues", key: K("v03", code), sheet: r.sheet, row: r.row, raw: r.values,
      refs: { parent_issue_id: ["issues", K(parent)], ...(comm ? { lead_community_id: ["communities", comm] as [string, string] } : {}) },
      values: {
        code, title: S(r, "Question") ?? code, success_criterion: S(r, "Success criterion"), full_test_code: verdict, scope_text: S(r, "Scope"),
        taxonomy_version: "v03", readiness: "not_assessed", maturity: "not_assessed", regulatory_status: "not_assessed", evidence_quality: [],
      },
    });
    for (const s of srcList(S(r, "Source IDs"), r, `Question ${code}`)) {
      plan.push({ type: "sub_issue_sources", key: K("v03", code, s), values: { context: "Coal register question source" }, refs: { sub_issue_id: ["sub_issues", K("v03", code)], source_id: ["sources", K("src", s)] }, sheet: r.sheet, row: r.row, raw: null });
    }
  }
  const notThree = issueCodes.filter((i) => perIssue.get(i) !== 3);
  if (notThree.length) L("warning", "baseline_mismatch", `Coal issues without exactly three questions: ${notThree.join(", ")}`);
  else L("info", "baseline_ok", `Coal taxonomy: ${issueCodes.length} issues, ${subs.size} questions, exactly three per issue`);

  // ---------------------------------------------------------------- dictionaries: same codes as oil & gas; coal wording kept as notes
  const stageNotes: Record<string, string> = {}, verdictNotes: Record<string, string> = {};
  const guide = wb.sheets.get("Monthly Guide");
  for (const r of guide?.rows ?? []) {
    const code = S(r, "Code");
    if (!code || !/^[A-Z]$/.test(code)) continue;
    if (!vocab.mappings.get("impl_stage")?.has(code) && !["G", "D", "S", "P", "U", "R", "X"].includes(code)) L("error", "dictionary", `Monthly Guide: stage code ${code} is not an oil & gas stage code`, r, code);
    const crit = S(r, "Decision criterion") ?? S(r, "What earns this status");
    if (crit) stageNotes[code] = crit;
  }
  for (const r of wb.sheets.get("Status Key")?.rows ?? []) {
    const code = S(r, "Code");
    if (!code) continue;
    if (!["NA", "N1", "A2", "T3", "D4", "E5"].includes(code)) { L("error", "dictionary", `Status Key: verdict code ${code} unknown`, r, code); continue; }
    const note = S(r, "Coal interpretation") ?? S(r, "Decision rule");
    if (note) verdictNotes[code] = note;
  }
  L("info", "dictionary", `Stage and verdict codes identical to oil & gas; coal decision wording kept for ${Object.keys(stageNotes).length} stages and ${Object.keys(verdictNotes).length} verdicts`);

  // ---------------------------------------------------------------- monthly observations
  const months = new Set<string>();
  const seenKeys = new Set<string>();
  const stageCount: Record<string, Record<string, number>> = {};
  for (const r of rows("Monthly History")) {
    const keyRaw = S(r, "Period key (YYYY-MM|ID)");
    if (!keyRaw) continue;
    const m = keyRaw.match(/^(\d{4})-(0[1-9]|1[0-2])\|(C\d{2}\.\d{2})$/);
    if (!m) { L("error", "invalid_month", `Monthly History key "${keyRaw}" is not YYYY-MM|Cnn.nn`, r, keyRaw); continue; }
    if (seenKeys.has(keyRaw)) { L("error", "duplicate_id", `Monthly History key ${keyRaw} duplicated`, r, keyRaw); continue; }
    seenKeys.add(keyRaw);
    const period = `${m[1]}-${m[2]}`, code = m[3];
    if (S(r, "Sub-issue ID") && S(r, "Sub-issue ID") !== code) L("error", "conflicting_mapping", `Monthly History ${keyRaw}: Sub-issue ID column says ${S(r, "Sub-issue ID")}`, r, keyRaw);
    if (!subs.has(code)) { L("error", "missing_parent", `Monthly History ${keyRaw}: ${code} is not a coal question`, r, keyRaw); continue; }
    const impl = S(r, "Implementation code"), verdict = S(r, "Full-test code") ?? "NA";
    const status = "Status" in r.values ? parseReadiness(S(r, "Status")) : null;
    if (status && !status.ok) { L("error", "unknown_code", `Monthly History ${keyRaw}: status "${S(r, "Status")}" unknown`, r, keyRaw); continue; }
    if (!(status?.code && !impl) && (!impl || !["G", "D", "S", "P", "U", "R", "X"].includes(impl))) { L("error", "unknown_code", `Monthly History ${keyRaw}: implementation code "${impl}" unknown`, r, keyRaw); continue; }
    if (!["NA", "N1", "A2", "T3", "D4", "E5"].includes(verdict)) { L("error", "unknown_code", `Monthly History ${keyRaw}: full-test code "${verdict}" unknown`, r, keyRaw); continue; }
    months.add(period);
    if (impl) (stageCount[period] ??= {})[impl] = (stageCount[period][impl] ?? 0) + 1;
    const note = S(r, "Movement note");
    plan.push({
      type: "observations", key: K(keyRaw), sheet: r.sheet, row: r.row, raw: r.values, refs: { sub_issue_id: ["sub_issues", K("v03", code)] },
      values: {
        period, impl_code: impl, ...(status ? { readiness: status.code } : {}), setting: S(r, "Evidence setting"), observed_milestone: S(r, "Observed implementation milestone"),
        next_milestone: S(r, "Next observable milestone"), full_test_code: verdict, evidence_basis: S(r, "Evidence basis"),
        regulatory_status_text: S(r, "Regulatory status recorded"), source_ids: S(r, "Source IDs"), sources: S(r, "Source URLs"),
        review_date: isoDate(r.values["Review date"]), movement_note: note, owner_text: S(r, "Review owner (optional)"),
        change_kind: S(r, "Change kind") ?? changeKind(note), ...("Event date" in r.values ? { event_date: isoDate(r.values["Event date"]) } : {}),
      },
    });
  }
  for (const [p, c] of Object.entries(stageCount)) {
    const n = Object.values(c).reduce((a, b) => a + b, 0);
    L("info", "month_summary", `Coal ${p}: ${n} observations · G ${c.G ?? 0} · D ${c.D ?? 0} · S ${c.S ?? 0} · P ${c.P ?? 0} · U ${c.U ?? 0} · R ${c.R ?? 0} · X ${(c.X ?? 0) + subs.size - n}`);
  }

  // ---------------------------------------------------------------- organisations and stakeholder roles
  const orgs = seen("Organisations", "Organisation ID");
  for (const [id, r] of orgs) {
    plan.push({
      type: "organisations", key: K("org", id), sheet: r.sheet, row: r.row, raw: r.values,
      values: { code: id, name: S(r, "Organisation / group") ?? id, potential_contribution: S(r, "Role and engagement boundary"), source_ids: S(r, "Source IDs"), entity_kind: "unreviewed", workspace: COAL },
    });
  }
  const ordinal = new Map<string, number>();
  for (const r of rows("Stakeholder Roles")) {
    const issue = S(r, "Issue ID"), orgId = S(r, "Organisation ID");
    if (!issue || !issueCodes.includes(issue)) { L("error", "invalid_parent", `Role row: issue "${issue}" not a coal issue`, r); continue; }
    const role = map("stakeholder_role", S(r, "Stakeholder role"), r, "Stakeholder role");
    if (!role) continue;
    const n = (ordinal.get(`${issue}|${role}`) ?? 0) + 1;
    ordinal.set(`${issue}|${role}`, n);
    const key = K(issue, role, String(n));
    plan.push({
      type: "stakeholder_assignments", key, sheet: r.sheet, row: r.row, raw: r.values, refs: { issue_id: ["issues", K(issue)] },
      values: { role, candidate_text: S(r, "Organisation / group") ?? orgId ?? "", contribution: S(r, "Assignment status / scope"), source_ids: S(r, "Source IDs"), source_note: "Coal register suggested target; not a confirmed mandate" },
    });
    if (orgId && orgs.has(orgId)) {
      plan.push({ type: "stakeholder_assignment_organisations", key: `${key}|${orgId}`, values: { match_basis: "exact_name", matched_text: orgId }, refs: { assignment_id: ["stakeholder_assignments", key], organisation_id: ["organisations", K("org", orgId)] }, sheet: r.sheet, row: r.row, raw: null });
      plan.push({ type: "organisation_issues", key: K("org", orgId, issue), values: {}, refs: { organisation_id: ["organisations", K("org", orgId)], issue_id: ["issues", K(issue)] }, sheet: r.sheet, row: r.row, raw: null });
    } else L("error", "missing_link", `Role row for ${issue}: organisation ID "${orgId}" not in Organisations`, r);
  }
  // one organisation ↔ issue link per pair
  const uniq = new Map<string, Planned>();
  for (const p of plan) if (!uniq.has(`${p.type}|${p.key}`)) uniq.set(`${p.type}|${p.key}`, p);
  plan.splice(0, plan.length, ...uniq.values());

  // ---------------------------------------------------------------- solutions and pilots
  const sols = seen("Solutions and Pilots", "Solution ID");
  for (const [code, r] of sols) {
    plan.push({
      type: "solutions", key: K("sol", code), sheet: r.sheet, row: r.row, raw: r.values,
      values: { code, title: S(r, "Mechanism") ?? code, provider_text: S(r, "Organisation / project"), evidence_type_text: S(r, "Evidence type"), gap_next_step: S(r, "Evidence limit / next step"), workspace: COAL, maturity: "not_assessed", regulatory_status: "not_assessed", evidence_quality: [] },
    });
    const { ids, unknown } = parseCoalIssueIds(S(r, "Issue IDs"), issueCodes);
    for (const u of unknown) L("error", "missing_link", `Solution ${code}: issue "${u}" not found`, r, code);
    for (const i of ids) plan.push({ type: "solution_issue_links", key: K("sol", code, i), values: { coverage: "not_assessed" }, refs: { solution_id: ["solutions", K("sol", code)], issue_id: ["issues", K(i)] }, sheet: r.sheet, row: r.row, raw: null });
    for (const s of srcList(S(r, "Source IDs"), r, `Solution ${code}`)) plan.push({ type: "solution_sources", key: K("sol", code, s), values: {}, refs: { solution_id: ["solutions", K("sol", code)], source_id: ["sources", K("src", s)] }, sheet: r.sheet, row: r.row, raw: null });
  }

  // ---------------------------------------------------------------- regulations → regulatory records of the coal workspace
  for (const r of rows("Regulations")) {
    const j = S(r, "Jurisdiction / topic"), instr = S(r, "Instrument / locator");
    if (!j) continue;
    const key = K("reg", j, instr ?? "");
    plan.push({
      type: "regulatory_precedents", key, sheet: r.sheet, row: r.row, raw: r.values, assignCode: ["REG", 3],
      values: { jurisdiction: j, instrument: instr, mechanism: S(r, "Practical requirement or precedent"), dates_note: S(r, "Date, status and next check"), record_kind: "documented", provenance_note: "Coal register v01 (regulations sheet); status to be checked against the cited source.", workspace: COAL },
    });
    const { ids, unknown } = parseCoalIssueIds(S(r, "Issues"), issueCodes);
    for (const u of unknown) L("error", "missing_link", `Regulation "${j}": issue "${u}" not found`, r);
    for (const i of ids) plan.push({ type: "precedent_issue_links", key: `${key}|${i}`, values: { rationale: "Coal register regulations sheet" }, refs: { precedent_id: ["regulatory_precedents", key], issue_id: ["issues", K(i)] }, sheet: r.sheet, row: r.row, raw: null });
    for (const s of srcList(S(r, "Source IDs"), r, `Regulation ${j}`)) plan.push({ type: "precedent_sources", key: `${key}|${s}`, values: {}, refs: { precedent_id: ["regulatory_precedents", key], source_id: ["sources", K("src", s)] }, sheet: r.sheet, row: r.row, raw: null });
  }

  // ---------------------------------------------------------------- briefing and oil & gas cutover
  const briefing = rows("Synthèse FR").map((r) => ({ topic: S(r, "Sujet") ?? "", text: S(r, "Lecture et priorité") ?? "" })).filter((b) => b.topic && b.text);
  const cutover: CutoverItem[] = rows("Legacy Crosswalk").map((r) => {
    const rel = S(r, "Relationship") ?? "";
    return { ogId: S(r, "O&G ID") ?? "", title: S(r, "Exact v04 title"), relationship: rel, targets: S(r, "Coal targets"), retire: !/^shared/i.test(rel) };
  }).filter((c) => /^\d{2}(\.\d{2})?$/.test(c.ogId));
  if (cutover.length) L("info", "cutover", `Legacy Crosswalk: ${cutover.filter((c) => c.retire).map((c) => c.ogId).join(", ")} move to coal (retired from oil & gas); ${cutover.filter((c) => !c.retire).map((c) => c.ogId).join(", ") || "none"} kept in oil & gas (shared subject)`);

  const counts = { issues: issueCodes.length, questions: subs.size, organisations: orgs.size, sources: sources.size, solutions: sols.size };
  return { plan, log, rawRows, counts, coal: { workspace: COAL, months: [...months].sort(), verdictNotes: { stages: stageNotes, verdicts: verdictNotes }, briefing, cutover } };
}
