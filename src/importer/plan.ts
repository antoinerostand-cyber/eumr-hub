/**
 * Turns workbook rows into an ordered plan of record upserts plus a review log.
 * Nothing here touches the database. Legal assertions are never corrected; inconsistencies are logged.
 */
import { classifyEntity, looksLikePersonalNames, norm, parseIssueIds, parsePublicationDate, splitList } from "./parse";
import type { RawRow, WorkbookData } from "./read";

export type Severity = "info" | "warning" | "error";
export type LogEntry = { severity: Severity; code: string; message: string; sheet?: string; row?: number; key?: string };
export type Ref = [type: string, key: string];
export type Planned = {
  type: string;            // record_type = table name
  key: string;             // import_key (stable natural key)
  values: Record<string, unknown>;
  refs?: Record<string, Ref>;
  assignCode?: [prefix: string, width: number];
  sheet: string;
  row: number | null;
  raw: Record<string, unknown> | null;
  flags?: { containsPersonalData?: boolean };
};

export const EXPECTED_HEADERS: Record<string, string[]> = {
  "Issue Register": ["Issue ID", "Issue title", "Lead community", "Definition", "Impact 1–4", "Effort 1–4", "Provisional readiness",
    "Evidence state", "Evidence and candidate approaches", "What remains unproven", "Next evidence to collect / validation test",
    "Source IDs", "Assessment scope", "Assessment status", "Investigation priority"],
  "Sub Issues": ["Sub-issue ID", "Parent ID", "Lead community", "Sub-issue", "Validation test / success criterion", "Provisional readiness",
    "Solution maturity", "Evidence quality", "Regulatory status", "Potential contributors", "Source IDs (context)", "Assessment basis / limits", "Assessment status"],
  "Stakeholder Roles": ["Issue ID", "Lead community", "Stakeholder role", "Candidate organisations / groups", "Engagement status", "Contribution / question"],
  Organisations: ["Organisation / group", "Category", "Relevant communities", "Issue IDs", "Potential contribution", "Engagement status"],
  "Solutions and Pilots": ["Solution ID", "Organisation / jurisdiction", "Solution / research lead", "Issue IDs", "Type", "Maturity",
    "Evidence quality", "Regulatory status", "Source IDs", "Evidence gap / next step"],
  Sources: ["Source ID", "Publication date / edition", "Evidence type", "Source title", "URL / reference", "Scope and limitations", "Review status"],
  "Readiness Overview": ["Implementation issues"],
};

/** Baseline stated in the brief §4 — verified, never forced. */
export const BASELINE = {
  "Issue Register": 22, "Sub Issues": 69, "Stakeholder Roles": 110, Organisations: 22, "Solutions and Pilots": 9, Sources: 41,
  communities: { "Commercial & Supply Chain": 6, "Measurement & Verification": 6, "Operations & Engineering": 5, "Regulatory & Institutional": 5 },
  readiness: { open: 2, candidate_solutions: 18, under_validation: 1, partially_resolved: 1, resolved: 0 },
};

export type Vocab = { mappings: Map<string, Map<string, string>> }; // vocab -> raw -> code

export type PlanResult = { plan: Planned[]; log: LogEntry[]; rawRows: RawRow[]; counts: Record<string, number> };

/** Interface links stated explicitly in the methodology §2 ("Separate ... "). Provenance recorded on each link. */
const METHODOLOGY_INTERFACES: [string, string, string][] = [
  ["03", "08", "Methodology §2: separate attribute transfer (#03) and scheme integrity (#08)."],
  ["08", "14", "Methodology §2: separate scheme integrity (#08) and acceptance (#14)."],
  ["03", "14", "Methodology §2: separate attribute transfer (#03) and acceptance (#14)."],
  ["05", "10", "Methodology §2: separate commercial allocation (#05) and intensity calculation (#10)."],
  ["09", "15", "Methodology §2: separate technical equivalence (#09) and formal recognition (#15)."],
  ["11", "13", "Methodology §2: separate prescribed LDAR (#11) and HSE incident closure (#13)."],
];

export function buildPlan(wb: WorkbookData, vocab: Vocab): PlanResult {
  const log: LogEntry[] = [];
  const plan: Planned[] = [];
  const rawRows: RawRow[] = [];
  const L = (severity: Severity, code: string, message: string, at?: RawRow, key?: string) =>
    log.push({ severity, code, message, sheet: at?.sheet, row: at?.row, key });

  const str = (r: RawRow, h: string): string | null => {
    const v = r.values[h];
    return v == null ? null : String(v);
  };
  const map = (vname: string, raw: string | null, at: RawRow, field: string): string | null => {
    if (raw == null) return null;
    const code = vocab.mappings.get(vname)?.get(raw.trim());
    if (!code) L("error", "unrecognised_value", `${field}: value "${raw}" is not in vocabulary "${vname}"`, at);
    return code ?? null;
  };

  for (const n of wb.packageNotes) L("info", "package_normalised", n);
  // ---------- sheet presence and header checks
  for (const [name, headers] of Object.entries(EXPECTED_HEADERS)) {
    const s = wb.sheets.get(name);
    if (!s) { L("error", "missing_sheet", `Worksheet "${name}" not found`); continue; }
    if (s.headerRow === -1) L("error", "missing_headers", `Worksheet "${name}": header row with ${headers.join(", ")} not found`);
    else if (s.headerRow !== 4 && name !== "Readiness Overview") L("warning", "header_row_moved", `Worksheet "${name}": headers found on row ${s.headerRow}, expected 4`);
  }
  for (const n of wb.sheetNames) if (!EXPECTED_HEADERS[n]) L("warning", "unexpected_sheet", `Worksheet "${n}" is not recognised and was ignored`);
  const overview = wb.sheets.get("Readiness Overview");
  if (overview) L("info", "derived_sheet_ignored", `Readiness Overview is a derived view: ${overview.formulaCells.length} formula cells not imported; dashboard recalculates from records.`);
  for (const s of wb.sheets.values()) {
    if (s.name !== "Readiness Overview" && s.formulaCells.length) L("warning", "formula_cells", `${s.name}: formula cells ignored at ${s.formulaCells.slice(0, 10).join(", ")}`);
  }
  const rows = (name: string) => wb.sheets.get(name)?.rows ?? [];
  for (const n of Object.keys(EXPECTED_HEADERS)) if (n !== "Readiness Overview") rawRows.push(...rows(n));

  const counts: Record<string, number> = {};
  for (const [n, exp] of Object.entries(BASELINE)) {
    if (typeof exp !== "number") continue;
    counts[n] = rows(n).length;
    if (rows(n).length !== exp) L("warning", "baseline_mismatch", `${n}: ${rows(n).length} data rows, brief baseline is ${exp}`);
    else L("info", "baseline_ok", `${n}: ${exp} data rows (matches baseline)`);
  }

  const dupCheck = (name: string, header: string) => {
    const seen = new Map<string, number>();
    const dups = new Set<string>();
    for (const r of rows(name)) {
      const id = str(r, header);
      if (!id) { L("error", "missing_required", `${header} is empty; row quarantined`, r); continue; }
      if (seen.has(id)) { dups.add(id); L("error", "duplicate_id", `${header} ${id} duplicates row ${seen.get(id)}; row quarantined`, r, id); }
      else seen.set(id, r.row);
    }
    return dups;
  };

  // ---------- communities (from Issue Register lead community column)
  const communityCode = (raw: string | null, at: RawRow) => map("community", raw, at, "Lead community");
  const communityNames = new Map<string, string>();
  for (const r of rows("Issue Register")) {
    const name = str(r, "Lead community");
    const code = communityCode(name, r);
    if (code && name) communityNames.set(code, name);
  }
  const shortNames: Record<string, string> = { CSC: "Commercial", MV: "MRV", OE: "Operations", RI: "Regulatory" };
  for (const [code, name] of [...communityNames].sort()) {
    plan.push({ type: "communities", key: code, values: { code, name, short_name: shortNames[code] ?? null }, sheet: "Issue Register", row: null, raw: { "Lead community": name } });
  }

  // ---------- sources
  const srcDups = dupCheck("Sources", "Source ID");
  const sourceIds = new Set<string>();
  for (const r of rows("Sources")) {
    const code = str(r, "Source ID");
    if (!code || srcDups.has(code)) continue;
    const title = str(r, "Source title");
    if (!title) { L("error", "missing_required", "Source title empty; row quarantined", r, code); continue; }
    sourceIds.add(code);
    const ref = str(r, "URL / reference");
    const isUrl = !!ref && /^https?:\/\//i.test(ref);
    if (!isUrl) L("info", "non_public_reference", `Source ${code} has no public URL ("${ref}"); flagged non-public, no redistribution assumed`, r, code);
    if (isUrl && !/^https:\/\//i.test(ref!)) L("warning", "insecure_url", `Source ${code} uses a non-HTTPS URL`, r, code);
    const ed = str(r, "Publication date / edition");
    const pd = parsePublicationDate(ed);
    if (pd.precision === "unknown") L("info", "date_not_parsed", `Source ${code}: publication date "${ed}" kept as text only`, r, code);
    plan.push({
      type: "sources", key: code, sheet: r.sheet, row: r.row, raw: r.values,
      values: {
        code, title, source_type: str(r, "Evidence type"), edition_text: ed,
        publication_date: pd.date, publication_date_precision: pd.precision,
        uri: isUrl ? ref : null, reference_note: isUrl ? null : ref, is_public_source: isUrl,
        limitations: str(r, "Scope and limitations"), review_state: map("source_review", str(r, "Review status"), r, "Review status") ?? "to_confirm",
      },
    });
  }
  const sourceList = (raw: string | null, at: RawRow, owner: string) => {
    const out: string[] = [];
    for (const s of splitList(raw)) {
      if (sourceIds.has(s)) out.push(s);
      else L("error", "missing_link", `${owner}: source ID "${s}" not found in Sources; link not created`, at, owner);
    }
    return [...new Set(out)];
  };

  // ---------- issues
  const issueDups = dupCheck("Issue Register", "Issue ID");
  const issueCodes: string[] = [];
  const issueCommunity = new Map<string, string>();
  const readinessCounts: Record<string, number> = {};
  const communityCounts: Record<string, number> = {};
  for (const r of rows("Issue Register")) {
    const code = str(r, "Issue ID");
    if (!code || issueDups.has(code)) continue;
    if (!/^\d{2,}$/.test(code)) { L("error", "invalid_id", `Issue ID "${code}" is not a zero-padded numeric string; quarantined`, r, code); continue; }
    const title = str(r, "Issue title");
    const comm = communityCode(str(r, "Lead community"), r);
    if (!title || !comm) { L("error", "missing_required", `Issue ${code}: title or lead community missing; quarantined`, r, code); continue; }
    const impact = r.values["Impact 1–4"], effort = r.values["Effort 1–4"];
    const ord = (v: unknown, f: string) => {
      if (v == null) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 4) { L("error", "out_of_range", `Issue ${code}: ${f} "${v}" outside 1–4; stored as not assessed`, r, code); return null; }
      return n;
    };
    const readiness = map("readiness", str(r, "Provisional readiness"), r, "Provisional readiness") ?? "not_assessed";
    issueCodes.push(code);
    issueCommunity.set(code, comm);
    readinessCounts[readiness] = (readinessCounts[readiness] ?? 0) + 1;
    const cname = str(r, "Lead community")!;
    communityCounts[cname] = (communityCounts[cname] ?? 0) + 1;
    plan.push({
      type: "issues", key: code, sheet: r.sheet, row: r.row, raw: r.values,
      refs: { lead_community_id: ["communities", comm] },
      values: {
        code, title, definition: str(r, "Definition"), impact: ord(impact, "Impact"), effort: ord(effort, "Effort"),
        readiness, evidence_state: str(r, "Evidence state"), evidence_narrative: str(r, "Evidence and candidate approaches"),
        unproven: str(r, "What remains unproven"), next_test: str(r, "Next evidence to collect / validation test"),
        assessment_scope: str(r, "Assessment scope"), assessment_status: map("assessment_status", str(r, "Assessment status"), r, "Assessment status"),
        investigation_priority: str(r, "Investigation priority"),
      },
    });
  }
  for (const [c, n] of Object.entries(BASELINE.communities)) {
    if ((communityCounts[c] ?? 0) !== n) L("warning", "baseline_mismatch", `Community "${c}": ${communityCounts[c] ?? 0} issues, baseline ${n}`);
  }
  for (const [k, n] of Object.entries(BASELINE.readiness)) {
    if ((readinessCounts[k] ?? 0) !== n) L("warning", "baseline_mismatch", `Issue readiness ${k}: ${readinessCounts[k] ?? 0}, baseline ${n}`);
  }
  L("info", "readiness_distribution", `Issue readiness: ${JSON.stringify(readinessCounts)}; communities: ${JSON.stringify(communityCounts)}`);

  // issue → sources, and imported readiness as first assessment entry
  for (const r of rows("Issue Register")) {
    const code = str(r, "Issue ID");
    if (!code || !issueCodes.includes(code)) continue;
    for (const s of sourceList(str(r, "Source IDs"), r, `Issue ${code}`)) {
      plan.push({ type: "issue_sources", key: `${code}|${s}`, values: { context: "Workbook issue source list" }, refs: { issue_id: ["issues", code], source_id: ["sources", s] }, sheet: r.sheet, row: r.row, raw: null });
    }
  }

  // ---------- sub-issues
  const subDups = dupCheck("Sub Issues", "Sub-issue ID");
  const subCodes: string[] = [];
  for (const r of rows("Sub Issues")) {
    const code = str(r, "Sub-issue ID");
    if (!code || subDups.has(code)) continue;
    const parent = str(r, "Parent ID");
    if (!parent || !issueCodes.includes(parent)) { L("error", "invalid_parent", `Sub-issue ${code}: parent "${parent}" not found; quarantined`, r, code); continue; }
    if (!code.startsWith(parent + ".") || !/^\d{2,}\.\d{2,}$/.test(code)) L("warning", "id_parent_mismatch", `Sub-issue ${code} does not follow "<parent>.<nn>" for parent ${parent}`, r, code);
    const title = str(r, "Sub-issue");
    if (!title) { L("error", "missing_required", `Sub-issue ${code}: title missing; quarantined`, r, code); continue; }
    const comm = communityCode(str(r, "Lead community"), r);
    if (comm && comm !== issueCommunity.get(parent)) L("warning", "community_mismatch", `Sub-issue ${code} lead community differs from parent ${parent}; preserved as given`, r, code);
    const eq = map("evidence_quality", str(r, "Evidence quality"), r, "Evidence quality");
    subCodes.push(code);
    plan.push({
      type: "sub_issues", key: code, sheet: r.sheet, row: r.row, raw: r.values,
      refs: { parent_issue_id: ["issues", parent], ...(comm ? { lead_community_id: ["communities", comm] as Ref } : {}) },
      values: {
        code, title, success_criterion: str(r, "Validation test / success criterion"),
        readiness: map("readiness", str(r, "Provisional readiness"), r, "Provisional readiness") ?? "not_assessed",
        maturity: map("maturity", str(r, "Solution maturity"), r, "Solution maturity") ?? "not_assessed",
        evidence_quality: eq && eq !== "not_assessed" ? [eq] : [],
        regulatory_status: map("regulatory_status", str(r, "Regulatory status"), r, "Regulatory status") ?? "not_assessed",
        potential_contributors: str(r, "Potential contributors"), assessment_basis: str(r, "Assessment basis / limits"),
        assessment_status: map("assessment_status", str(r, "Assessment status"), r, "Assessment status"),
      },
    });
    for (const s of sourceList(str(r, "Source IDs (context)"), r, `Sub-issue ${code}`)) {
      plan.push({ type: "sub_issue_sources", key: `${code}|${s}`, values: { context: "Workbook context source" }, refs: { sub_issue_id: ["sub_issues", code], source_id: ["sources", s] }, sheet: r.sheet, row: r.row, raw: null });
    }
  }
  for (const c of issueCodes) if (!subCodes.some((s) => s.startsWith(c + "."))) L("warning", "issue_without_sub_issues", `Issue ${c} has no sub-issues`, undefined, c);

  // imported readiness snapshots as first assessment history entries
  for (const p of plan.filter((x) => x.type === "issues" || x.type === "sub_issues")) {
    const isIssue = p.type === "issues";
    plan.push({
      type: "assessments", key: `${p.type}|${p.key}|readiness|import`, sheet: p.sheet, row: p.row, raw: null,
      refs: { [isIssue ? "issue_id" : "sub_issue_id"]: [p.type, p.key] },
      values: {
        dimension: "readiness", value: p.values.readiness, scope: isIssue ? p.values.assessment_scope : null,
        rationale: "Provisional value imported from the workbook; not a compliance determination.", approval_state: "provisional",
      },
    });
  }

  // ---------- organisations
  const orgRows = rows("Organisations");
  const orgNames = new Map<string, string>(); // exact name -> key
  for (const r of orgRows) {
    const name = str(r, "Organisation / group");
    if (!name) { L("error", "missing_required", "Organisation name empty; quarantined", r); continue; }
    if (orgNames.has(name)) { L("error", "duplicate_id", `Organisation "${name}" duplicated; quarantined`, r, name); continue; }
    orgNames.set(name, name);
    const category = str(r, "Category");
    const kind = classifyEntity(name, category);
    if (kind !== "unreviewed") L("info", "entity_kind", `"${name}" classified as ${kind} from structure/category; not treated as a single legal entity`, r, name);
    const contribution = str(r, "Potential contribution");
    const personal = looksLikePersonalNames(contribution);
    if (personal) L("warning", "personal_data", `"${name}": potential contribution appears to name individuals; marked as personal data (never public)`, r, name);
    const commRaw = str(r, "Relevant communities");
    const issueRaw = str(r, "Issue IDs");
    plan.push({
      type: "organisations", key: name, sheet: r.sheet, row: r.row, raw: r.values, assignCode: ["ORG", 3],
      flags: { containsPersonalData: personal },
      values: { name, entity_kind: kind, category, engagement_status: str(r, "Engagement status"), potential_contribution: contribution, communities_raw: commRaw, issue_ids_raw: issueRaw },
    });
    const comms = commRaw?.trim() === "All four" ? ["CSC", "MV", "OE", "RI"] : splitList(commRaw).map((c) => {
      const code = vocab.mappings.get("community")?.get(c);
      if (!code) L("error", "unrecognised_value", `"${name}": community "${c}" not recognised`, r, name);
      return code;
    }).filter((x): x is string => !!x);
    for (const c of new Set(comms)) plan.push({ type: "organisation_communities", key: `${name}|${c}`, values: {}, refs: { organisation_id: ["organisations", name], community_id: ["communities", c] }, sheet: r.sheet, row: r.row, raw: null });
    const { ids, unknown } = parseIssueIds(issueRaw, issueCodes);
    for (const u of unknown) L("error", "missing_link", `"${name}": issue ID "${u}" not recognised`, r, name);
    if (/[–—]/.test(issueRaw ?? "")) L("info", "range_expanded", `"${name}": range "${issueRaw}" expanded to ${ids.length} canonical issue IDs`, r, name);
    for (const i of ids) plan.push({ type: "organisation_issues", key: `${name}|${i}`, values: {}, refs: { organisation_id: ["organisations", name], issue_id: ["issues", i] }, sheet: r.sheet, row: r.row, raw: null });
  }

  // ---------- stakeholder roles: preserve strings; link exact names only
  const ordinal = new Map<string, number>();
  const ambiguousSeen = new Set<string>();
  const unresolved = new Set<string>();
  for (const r of rows("Stakeholder Roles")) {
    const issue = str(r, "Issue ID");
    const roleRaw = str(r, "Stakeholder role");
    const cand = str(r, "Candidate organisations / groups");
    if (!issue || !issueCodes.includes(issue)) { L("error", "invalid_parent", `Role row: issue "${issue}" not found; quarantined`, r); continue; }
    const role = map("stakeholder_role", roleRaw, r, "Stakeholder role");
    if (!role || !cand) { L("error", "missing_required", `Role row for ${issue}: role or candidates missing; quarantined`, r); continue; }
    const commRaw = str(r, "Lead community");
    if (communityCode(commRaw, r) !== issueCommunity.get(issue)) L("warning", "community_mismatch", `Role row for ${issue}: community differs from issue lead community`, r);
    const n = (ordinal.get(`${issue}|${role}`) ?? 0) + 1;
    ordinal.set(`${issue}|${role}`, n);
    const key = `${issue}|${role}|${n}`;
    plan.push({
      type: "stakeholder_assignments", key, sheet: r.sheet, row: r.row, raw: r.values, refs: { issue_id: ["issues", issue] },
      values: { role, candidate_text: cand, engagement_status: str(r, "Engagement status"), contribution: str(r, "Contribution / question"), source_note: "Workbook suggested target; not a confirmed mandate" },
    });
    for (const token of splitList(cand, /;/)) {
      if (orgNames.has(token)) {
        plan.push({ type: "stakeholder_assignment_organisations", key: `${key}|${token}`, values: { match_basis: "exact_name", matched_text: token }, refs: { assignment_id: ["stakeholder_assignments", key], organisation_id: ["organisations", token] }, sheet: r.sheet, row: r.row, raw: null });
        continue;
      }
      const partial = [...orgNames.keys()].filter((o) => o.split(" / ").some((part) => norm(part).toLowerCase() === norm(token).toLowerCase()) || o.toLowerCase().includes(token.toLowerCase()));
      if (partial.length && !ambiguousSeen.has(token)) {
        ambiguousSeen.add(token);
        L("warning", "ambiguous_name", `Candidate "${token}" partially matches ${partial.map((p) => `"${p}"`).join(", ")}; not linked (needs curator-approved alias)`, r, token);
      } else if (!partial.length) unresolved.add(token);
    }
  }
  if (unresolved.size) L("info", "unresolved_groups", `${unresolved.size} candidate strings are generic groups/roles and remain text only: ${[...unresolved].sort().join("; ")}`);

  // ---------- solutions, research leads and the seed pilot
  const solDups = dupCheck("Solutions and Pilots", "Solution ID");
  for (const r of rows("Solutions and Pilots")) {
    const code = str(r, "Solution ID");
    if (!code || solDups.has(code)) continue;
    if (!/^SOL-\d{3,}$/.test(code)) L("warning", "invalid_id", `Solution ID "${code}" does not match SOL-nnn; preserved`, r, code);
    const title = str(r, "Solution / research lead");
    if (!title) { L("error", "missing_required", `Solution ${code}: title missing; quarantined`, r, code); continue; }
    const type = map("solution_type", str(r, "Type"), r, "Type");
    const eq = map("evidence_quality", str(r, "Evidence quality"), r, "Evidence quality");
    const provider = str(r, "Organisation / jurisdiction");
    const isLead = type === "research_lead" || type === "benchmark_research_leads";
    plan.push({
      type: "solutions", key: code, sheet: r.sheet, row: r.row, raw: r.values,
      values: {
        code, title, provider_text: provider, solution_type: type, is_research_lead: isLead,
        maturity: map("maturity", str(r, "Maturity"), r, "Maturity") ?? "not_assessed",
        evidence_quality: eq && eq !== "not_assessed" ? [eq] : [],
        regulatory_status: map("regulatory_status", str(r, "Regulatory status"), r, "Regulatory status") ?? "not_assessed",
        gap_next_step: str(r, "Evidence gap / next step"),
      },
    });
    const srcRaw = str(r, "Source IDs");
    if (!srcRaw) L("warning", "missing_sources", `Solution ${code} has no source IDs`, r, code);
    for (const s of sourceList(srcRaw, r, `Solution ${code}`)) plan.push({ type: "solution_sources", key: `${code}|${s}`, values: {}, refs: { solution_id: ["solutions", code], source_id: ["sources", s] }, sheet: r.sheet, row: r.row, raw: null });
    const { ids, unknown } = parseIssueIds(str(r, "Issue IDs"), issueCodes);
    for (const u of unknown) L("error", "missing_link", `Solution ${code}: issue "${u}" not found`, r, code);
    for (const i of ids) plan.push({ type: "solution_issue_links", key: `${code}|${i}`, values: { coverage: "not_assessed" }, refs: { solution_id: ["solutions", code], issue_id: ["issues", i] }, sheet: r.sheet, row: r.row, raw: null });
    if (provider && orgNames.has(provider)) {
      plan.push({ type: "solution_organisations", key: `${code}|${provider}`, values: { role: isLead ? "research_lead" : "provider", match_basis: "exact_name" }, refs: { solution_id: ["solutions", code], organisation_id: ["organisations", provider] }, sheet: r.sheet, row: r.row, raw: null });
    } else if (provider) {
      L("info", "provider_not_linked", `Solution ${code}: "${provider}" is not an exact organisation name; kept as text`, r, code);
    }

    // jurisdiction research leads → regulatory_precedents (research_lead, not verified)
    if (type === "benchmark_research_leads") {
      const jurisdictions = title.split("/").map((s) => s.trim()).filter(Boolean);
      for (const j of jurisdictions) {
        plan.push({
          type: "regulatory_precedents", key: `${code}|${j}`, sheet: r.sheet, row: r.row, raw: r.values, assignCode: ["REG", 3],
          values: { jurisdiction: j, record_kind: "research_lead", instrument_status: "not_verified",
            provenance_note: `Research lead listed in ${code}; exact provisions, status and implementation evidence not yet documented.`,
            transferability: null },
        });
        for (const i of ids) plan.push({ type: "precedent_issue_links", key: `${code}|${j}|${i}`, values: { rationale: `Issue tag inherited from ${code}; not reviewed for this jurisdiction.` }, refs: { precedent_id: ["regulatory_precedents", `${code}|${j}`], issue_id: ["issues", i] }, sheet: r.sheet, row: r.row, raw: null });
      }
      const methodologyLeads = ["Alberta", "New Mexico", "Colorado", "California", "Norway", "Australia", "Canada"];
      const missing = methodologyLeads.filter((m) => !jurisdictions.includes(m));
      if (missing.length) L("warning", "methodology_discrepancy", `${code} lists ${jurisdictions.join(", ")}; the methodology/brief also names ${missing.join(", ")}. Not added automatically (workbook is source of record).`, r, code);
    }

    // seed real-world pilot from SOL-001 (stakeholder-reported; no invented outcomes)
    if (type === "industrial_pilot") {
      plan.push({
        type: "pilots", key: code, sheet: r.sheet, row: r.row, raw: r.values, assignCode: ["PIL", 3],
        values: {
          title, products: /LNG/i.test(title) ? ["lng"] : [],
          objective: "Link producer-level MRV attributes to purchased volumes following the contractual chain of title (Trace & Claim).",
          design: "As described in the methodology §4: attributes follow the contractual chain of title; competent-authority validation of the supporting compliance dossier sought after retirement.",
          results: null, results_status: "not_reported",
          authority_involvement: "Validation sought (stakeholder-reported). No authority decision recorded.",
          acceptance_scope: "None documented.",
          replication_limits: str(r, "Evidence gap / next step"),
          maturity: map("maturity", str(r, "Maturity"), r, "Maturity") ?? "not_assessed",
          evidence_quality: eq ? [eq] : [], regulatory_status: map("regulatory_status", str(r, "Regulatory status"), r, "Regulatory status") ?? "not_assessed",
          environmental_effect: "unknown",
          uncertainties: "Outcomes and authority acceptance not independently documented. Not evidence of regulatory approval or of global emission reductions.",
        },
      });
      plan.push({ type: "pilot_solutions", key: `${code}|${code}`, values: {}, refs: { pilot_id: ["pilots", code], solution_id: ["solutions", code] }, sheet: r.sheet, row: r.row, raw: null });
      for (const i of ids) plan.push({ type: "pilot_issues", key: `${code}|${i}`, values: {}, refs: { pilot_id: ["pilots", code], issue_id: ["issues", i] }, sheet: r.sheet, row: r.row, raw: null });
    }
  }

  // ---------- issue interfaces stated in the methodology
  for (const [a, b, why] of METHODOLOGY_INTERFACES) {
    if (!issueCodes.includes(a) || !issueCodes.includes(b)) continue;
    plan.push({ type: "issue_links", key: `${a}|${b}|interface`, values: { relationship: "interface", rationale: why }, refs: { from_issue_id: ["issues", a], to_issue_id: ["issues", b] }, sheet: "methodology", row: null, raw: null });
  }

  // unreferenced sources
  const referenced = new Set(plan.filter((p) => p.refs?.source_id).map((p) => p.refs!.source_id[1]));
  const unref = [...sourceIds].filter((s) => !referenced.has(s));
  if (unref.length) L("info", "unreferenced_sources", `Sources not cited by any issue, sub-issue or solution: ${unref.join(", ")}`);

  return { plan, log, rawRows, counts };
}
