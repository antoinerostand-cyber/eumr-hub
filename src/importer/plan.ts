/**
 * Turns workbook rows into an ordered plan of record upserts plus a review log.
 * Nothing here touches the database. Legal assertions are never corrected; inconsistencies are logged.
 */
import { classifyEntity, looksLikePersonalNames, norm, parseIssueIds, parsePublicationDate, parseStatus, splitList } from "./parse";
import type { RawRow, WorkbookData } from "./read";
import { adaptV04, buildV04Extras, detectProfile, SOURCE_TO_TARGET, type V04Meta } from "./plan_v04";
import { buildCoalPlan, isCoalWorkbook, type CoalMeta } from "./plan_coal";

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

/**
 * Headers used only to LOCATE the header row of each sheet (any row 1–10). Columns are then read by name;
 * fields whose column is absent are left untouched in the database (never blanked).
 */
export const EXPECTED_HEADERS: Record<string, string[]> = {
  "Issue Register": ["Issue ID", "Lead community"],
  "Sub Issues": ["Sub-issue ID"],
  "Baseline Sub Issues": ["Sub-issue ID", "Parent ID"],
  "Stakeholder Roles": ["Issue ID", "Stakeholder role"],
  Organisations: ["Organisation / group"],
  "Solutions and Pilots": ["Solution ID"],
  Sources: ["Source ID"],
  "Readiness Overview": [],
  "Monthly History": ["Period key (YYYY-MM|ID)"],
  "Monthly Guide": ["Code"],
  "Status Key": ["Code"],
  "Review Crosswalk": ["Legacy ID", "v03 ID"],
  "Monthly Detail": ["ID", "Stage code"],
  "Monthly Map": ["Implementation stage", "Questions"],
  "Coding Handoff": [],
  "Export Info": ["Field", "Value"],
  // coal register
  Regulations: ["Jurisdiction / topic"],
  "Legacy Crosswalk": ["O&G ID"],
  "Synthèse FR": ["Sujet"],
  "App Handoff": ["Requirement"],
};

/** Columns that must exist for a sheet to be imported (by profile). */
export const REQUIRED_COLUMNS: Record<string, string[]> = {
  "Issue Register": ["Issue ID", "Issue title", "Lead community"],
  "Sub Issues": ["Sub-issue ID", "Parent ID", "Sub-issue"],
  "Stakeholder Roles": ["Issue ID", "Stakeholder role", "Candidate organisations / groups"],
  Organisations: ["Organisation / group"],
  "Solutions and Pilots": ["Solution ID", "Solution / research lead", "Issue IDs"],
  Sources: ["Source ID", "Source title", "URL / reference"],
};

/** Baseline stated in the brief §4 — verified, never forced. */
export const BASELINE = {
  "Issue Register": 22, "Sub Issues": 69, "Stakeholder Roles": 110, Organisations: 22, "Solutions and Pilots": 9, Sources: 41,
  communities: { "Commercial & Supply Chain": 6, "Measurement & Verification": 6, "Operations & Engineering": 5, "Regulatory & Institutional": 5 },
  readiness: { open: 2, candidate_solutions: 18, under_validation: 1, partially_resolved: 1, resolved: 0 },
};

export type Vocab = { mappings: Map<string, Map<string, string>> }; // vocab -> raw -> code

export type PlanResult = { plan: Planned[]; log: LogEntry[]; rawRows: RawRow[]; counts: Record<string, number>; profile: "v1" | "v04" | "coal"; v04?: V04Meta; coal?: CoalMeta; workspace: string };

/** Interface links stated explicitly in the methodology §2 ("Separate ... "). Provenance recorded on each link. */
const METHODOLOGY_INTERFACES: [string, string, string][] = [
  ["03", "08", "Methodology §2: separate attribute transfer (#03) and scheme integrity (#08)."],
  ["08", "14", "Methodology §2: separate scheme integrity (#08) and acceptance (#14)."],
  ["03", "14", "Methodology §2: separate attribute transfer (#03) and acceptance (#14)."],
  ["05", "10", "Methodology §2: separate commercial allocation (#05) and intensity calculation (#10)."],
  ["09", "15", "Methodology §2: separate technical equivalence (#09) and formal recognition (#15)."],
  ["11", "13", "Methodology §2: separate prescribed LDAR (#11) and HSE incident closure (#13)."],
];

export function buildPlan(wbIn: WorkbookData, vocab: Vocab): PlanResult {
  if (isCoalWorkbook(wbIn)) {
    const r = buildCoalPlan(wbIn, vocab);
    return { ...r, profile: "coal", workspace: "coal" };
  }
  const profile = detectProfile(wbIn);
  const wb = profile === "v04" ? adaptV04(wbIn) : wbIn;
  const log: LogEntry[] = [];
  const plan: Planned[] = [];
  const rawRows: RawRow[] = [];
  const L = (severity: Severity, code: string, message: string, at?: RawRow, key?: string) =>
    log.push({ severity, code, message, sheet: at?.sheet, row: at?.row, key });

  // undefined = column absent from this workbook (field left untouched); null = empty cell
  const str = (r: RawRow, h: string): string | null => {
    if (!(h in r.values)) return undefined as unknown as null;
    const v = r.values[h];
    return v == null ? null : String(v);
  };
  const map = (vname: string, raw: string | null, at: RawRow, field: string): string | null => {
    if (raw === undefined) return undefined as unknown as null;
    if (raw == null) return null;
    const code = vocab.mappings.get(vname)?.get(raw.trim());
    if (!code) L("error", "unrecognised_value", `${field}: value "${raw}" is not in vocabulary "${vname}"`, at);
    return code ?? null;
  };

  for (const n of wb.packageNotes) L("info", "package_normalised", n);
  L("info", "workbook_profile", profile === "v04" ? "v04 monthly tracker: 66 active questions (Sub Issues), 69 legacy (Baseline Sub Issues), Monthly History observations" : "v1 register: 69 sub-issues");
  // ---------- sheet presence and header checks (header row located by name, any of rows 1–10)
  for (const [name, cols] of Object.entries(REQUIRED_COLUMNS)) {
    const s = wb.sheets.get(name);
    if (!s) { L("error", "missing_sheet", `Worksheet "${name}" not found`); continue; }
    if (s.headerRow === -1) { L("error", "missing_headers", `Worksheet "${name}": header row not found`); continue; }
    for (const c of cols) if (!s.headers.includes(c)) L("error", "missing_column", `Worksheet "${name}": required column "${c}" not found`);
  }
  const DERIVED = ["Readiness Overview", "Coding Handoff", "Monthly Map", "Monthly Detail"];
  for (const n of wb.sheetNames) if (!EXPECTED_HEADERS[n] && !SOURCE_TO_TARGET[n]) L("warning", "unexpected_sheet", `Worksheet "${n}" is not recognised and was ignored`);
  for (const d of DERIVED) {
    const s = wbIn.sheets.get(d);
    if (s) L("info", "derived_sheet_ignored", `${d} is a derived/reference view (${s.formulaCells.length} formula cells, not executed); the app recalculates from records${d.startsWith("Monthly") ? " and reconciles against its cached values" : ""}.`);
  }
  for (const s of wbIn.sheets.values()) {
    if (!DERIVED.includes(s.name) && s.formulaCells.length) L("info", "formula_cells", `${s.name}: ${s.formulaCells.length} formula cell(s) ignored (e.g. ${s.formulaCells.slice(0, 3).join(", ")}); raw fields only`);
  }
  const rows = (name: string) => wb.sheets.get(name)?.rows ?? [];
  for (const n of Object.keys(REQUIRED_COLUMNS)) rawRows.push(...rows(n));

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
        baseline_update: str(r, "27 Nov update / proposed focus"), review_state_text: str(r, "Review state"),
        ...(parseStatus(str(r, "Status")) ?? {}),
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
        taxonomy_version: "v02",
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

  let v04: V04Meta | undefined;
  if (profile === "v04") {
    for (const n of ["Monthly History", "Review Crosswalk", "Active Sub Issues"]) rawRows.push(...rows(n));
    v04 = buildV04Extras(wbIn, wb, plan, log, { issueCodes, issueCommunity, communityCode });
  }
  // absent columns → field untouched (never blanked by a refresh)
  for (const p of plan) p.values = Object.fromEntries(Object.entries(p.values).filter(([, v]) => v !== undefined));
  return { plan, log, rawRows, counts, profile, v04, workspace: "og" };
}
