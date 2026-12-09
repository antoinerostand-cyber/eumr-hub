/**
 * Declarative field specifications for editable entities. Server actions only ever write columns
 * declared here (column allow-list), with values validated against controlled vocabularies.
 */
import type { VocabMap } from "./vocab";
import { isValid } from "./vocab";
import { ROUTES } from "./routes";

export type FieldKind = "text" | "textarea" | "ordinal" | "vocab" | "vocabMulti" | "date" | "bool" | "select" | "url" | "list" | "community" | "issue";
export type Field = {
  name: string;
  label: string;
  kind: FieldKind;
  vocab?: string;
  options?: [string, string][];
  required?: boolean;
  help?: string;
  createOnly?: boolean;
};
export type CodeRule = { prefix: string; width: number; sep: string } | "issue" | "sub_issue";
export type EntitySpec = {
  type: string;
  table: string;
  label: string;
  code: CodeRule;
  titleField: string;
  path: (code: string) => string;
  fields: Field[];
};

const T = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, kind: "text", ...extra });
const A = (name: string, label: string, extra: Partial<Field> = {}): Field => ({ name, label, kind: "textarea", ...extra });
const V = (name: string, label: string, vocab: string, extra: Partial<Field> = {}): Field => ({ name, label, kind: "vocab", vocab, ...extra });
const VM = (name: string, label: string, vocab: string): Field => ({ name, label, kind: "vocabMulti", vocab });
const S = (name: string, label: string, options: [string, string][]): Field => ({ name, label, kind: "select", options });

const ACT_KIND: [string, string][] = [["implementing_act", "Implementing act"], ["delegated_act", "Delegated act"], ["legislative_act", "Legislative act"], ["recommendation", "Recommendation"], ["guidance", "Guidance"], ["other", "Other"]];
const ACT_TEXT: [string, string][] = [["future_act", "Future act"], ["agreed_text", "Agreed text (not yet adopted)"], ["proposal", "Proposal"], ["in_force", "Law in force"]];
const ACT_STATUS: [string, string][] = [["expected", "Expected"], ["in_preparation", "In preparation"], ["consultation", "Consultation"], ["adopted", "Adopted"], ["published", "Published (OJ)"], ["in_force", "In force"], ["withdrawn", "Withdrawn"]];
const ACT_SCOPE: [string, string][] = [["general", "General"], ["country_procedure", "Procedure for countries"], ["country_decision", "Decision on a given country"]];
const CASE_STATUS_OPTS: [string, string][] = [["proposed", "Proposed"], ["in_preparation", "In preparation"], ["ready", "Ready"], ["submitted", "Submitted"], ["answered", "Answered"], ["dropped", "Dropped"]];

export const ENTITIES: Record<string, EntitySpec> = {
  issue: {
    type: "issue", table: "issues", label: "Issue", code: "issue", titleField: "title", path: (c) => `/issues/${c}`,
    fields: [
      T("title", "Title", { required: true }),
      { name: "lead_community_id", label: "Lead community", kind: "community", required: true },
      A("definition", "Definition"),
      A("why_it_matters", "Why it matters"),
      { name: "impact", label: "Impact (1–4, workbook scale)", kind: "ordinal" },
      { name: "effort", label: "Effort (1–4, workbook scale)", kind: "ordinal" },
      T("evidence_state", "Evidence state (label)"),
      A("evidence_narrative", "Evidence and candidate approaches"),
      A("unproven", "What remains unproven"),
      A("next_test", "Next evidence to collect / validation test"),
      A("assessment_scope", "Assessment scope"),
      VM("products", "Products", "product"),
      { name: "jurisdictions", label: "Jurisdictions (comma-separated)", kind: "list" },
      V("assessment_status", "Assessment status", "assessment_status"),
      A("investigation_priority", "Investigation priority"),
    ],
  },
  // active (v03) question: the fields of the v04 "Sub Issues" sheet; taxonomy version defaults to the active one
  question: {
    type: "question", table: "sub_issues", label: "Question", code: "sub_issue", titleField: "title", path: (c) => `/questions/${c}`,
    fields: [
      { name: "parent_issue_id", label: "Parent issue", kind: "issue", required: true, createOnly: true },
      { name: "lead_community_id", label: "Lead community", kind: "community" },
      A("title", "Question", { required: true }),
      A("success_criterion", "Success criterion"),
      V("full_test_code", "Full-test verdict (status code)", "full_test"),
      A("evidence_basis", "Evidence quality / basis"),
      A("regulatory_status_text", "Regulatory status (recorded)"),
      A("assessment_text", "Assessment and remaining evidence"),
      A("source_urls", "Review source URLs (one per line)"),
      A("potential_contributors", "Potential contributors (text; not confirmed participation)"),
      { name: "review_date", label: "Review date", kind: "date" },
      { name: "validation_route", label: "Validation route (how it moves from Candidate solutions to Under validation)", kind: "select", options: ROUTES, help: "Used by the year plan. A pilot or test is flagged when no pilot is linked." },
    ],
  },
  // historical (v02) question, kept for history and old links
  sub_issue: {
    type: "sub_issue", table: "sub_issues", label: "Historical question", code: "sub_issue", titleField: "title", path: (c) => `/sub-issues/${c}`,
    fields: [
      { name: "parent_issue_id", label: "Parent issue", kind: "issue", required: true, createOnly: true },
      T("title", "Question / title", { required: true }),
      A("success_criterion", "Validation test / success criterion"),
      V("readiness", "Readiness", "readiness"),
      V("maturity", "Solution maturity", "maturity"),
      VM("evidence_quality", "Evidence quality (labels, not ratings)", "evidence_quality"),
      V("regulatory_status", "Regulatory status", "regulatory_status"),
      A("potential_contributors", "Potential contributors (text; not confirmed participation)"),
      A("assessment_basis", "Assessment basis / limits"),
      V("assessment_status", "Assessment status", "assessment_status"),
      A("proposed_next_action", "Proposed next action"),
    ],
  },
  act: {
    type: "act", table: "legal_instruments", label: "Legal instrument", code: { prefix: "IA", width: 3, sep: "-" }, titleField: "title", path: (c) => `/acts/${c}`,
    fields: [
      A("title", "Title / object", { required: true }),
      S("instrument_kind", "Legal nature", ACT_KIND),
      S("text_status", "Text (law in force / agreed text / future act)", ACT_TEXT),
      A("legal_basis", "Article / legal basis"),
      T("version_text", "Version of the text"),
      T("authority", "Authority"),
      S("status", "Status", ACT_STATUS),
      S("scope_kind", "Scope", ACT_SCOPE),
      T("country", "Country (country decisions only)"),
      { name: "due_date", label: "Due / planned date", kind: "date" },
      { name: "effective_date", label: "Effective date", kind: "date" },
      { name: "official_url", label: "Official source (URL)", kind: "url" },
      A("decision_expected", "Decision expected from the Commission"),
      A("notes", "Notes"),
    ],
  },
  case: {
    type: "case", table: "commission_cases", label: "Case for the Commission", code: { prefix: "CASE", width: 3, sep: "-" }, titleField: "title", path: (c) => `/acts/cases/${c}`,
    fields: [
      A("title", "Case", { required: true }),
      A("question_to_commission", "Question the Commission can settle"),
      A("description", "Description (anonymised)"),
      S("status", "Status", CASE_STATUS_OPTS),
      A("unfavourable_outcome", "Unfavourable result or missing data access (record it too)"),
      A("data_access", "Data access"),
      A("notes", "Notes"),
    ],
  },
  solution: {
    type: "solution", table: "solutions", label: "Solution / research lead", code: { prefix: "SOL", width: 3, sep: "-" }, titleField: "title", path: (c) => `/solutions/${c}`,
    fields: [
      T("title", "Title", { required: true }),
      T("provider_text", "Organisation / jurisdiction (as stated)"),
      A("description", "Mechanism / description"),
      V("solution_type", "Type", "solution_type"),
      { name: "is_research_lead", label: "Research lead only (not a documented solution)", kind: "bool" },
      A("applicability", "Applicability (product, chain, jurisdiction, conditions)"),
      VM("products", "Products", "product"),
      T("geography", "Geography"),
      V("maturity", "Maturity", "maturity"),
      VM("evidence_quality", "Evidence quality", "evidence_quality"),
      V("regulatory_status", "Regulatory status", "regulatory_status"),
      V("environmental_effect", "Environmental effectiveness", "environmental_effect"),
      A("environmental_notes", "Baseline, counterfactual, double-counting / reshuffling risk"),
      A("cost_performance", "Cost / performance (only if authorised)"),
      A("data_assurance_requirements", "Data / assurance requirements"),
      A("limitations", "Limitations"),
      A("gap_next_step", "Evidence gap / next step"),
    ],
  },
  source: {
    type: "source", table: "sources", label: "Source", code: { prefix: "R", width: 2, sep: "" }, titleField: "title", path: (c) => `/evidence/sources/${c}`,
    fields: [
      T("title", "Title", { required: true }),
      T("authors_publisher", "Authors / publisher"),
      T("source_type", "Source / evidence type"),
      T("edition_text", "Publication date / edition (as stated)"),
      { name: "publication_date", label: "Publication date (structured)", kind: "date" },
      S("publication_date_precision", "Date precision", [["unknown", "Unknown"], ["year", "Year"], ["month", "Month"], ["day", "Day"]]),
      { name: "uri", label: "URL (https)", kind: "url" },
      A("reference_note", "Reference (if no URL)"),
      T("document_identifier", "Document identifier"),
      { name: "is_public_source", label: "Publicly available source", kind: "bool" },
      S("redistribution_rights", "Redistribution rights", [["not_assessed", "Not assessed"], ["link_only", "Link only"], ["permitted", "Permitted"], ["not_permitted", "Not permitted"]]),
      A("limitations", "Scope and limitations"),
      V("review_state", "Review state", "source_review"),
      S("link_status", "Link status", [["unchecked", "Unchecked"], ["ok", "OK"], ["broken", "Broken"], ["stale", "Stale"]]),
    ],
  },
  evidence: {
    type: "evidence", table: "evidence_items", label: "Evidence item", code: { prefix: "EV", width: 4, sep: "-" }, titleField: "claim", path: (c) => `/evidence/items/${c}`,
    fields: [
      A("claim", "Claim or observation", { required: true }),
      A("summary", "Summary / excerpt"),
      T("locator", "Exact locator (article / section / page)"),
      S("provenance", "Provenance", [["reported", "Reported"], ["observed", "Observed"], ["analytical", "Analytical"]]),
      VM("evidence_quality", "Evidence type", "evidence_quality"),
      A("scope", "Scope"),
      VM("products", "Products", "product"),
      { name: "jurisdictions", label: "Jurisdictions (comma-separated)", kind: "list" },
      A("relevance", "Relevance"),
      A("limitations", "Limitations"),
      A("sample_uncertainty", "Sample size / uncertainty"),
      S("independent_status", "Independence", [["not_independent", "Not independent"], ["independent", "Independent"], ["unknown", "Unknown"]]),
    ],
  },
  precedent: {
    type: "precedent", table: "regulatory_precedents", label: "Regulatory precedent", code: { prefix: "REG", width: 3, sep: "-" }, titleField: "jurisdiction", path: (c) => `/regulations/${c}`,
    fields: [
      T("jurisdiction", "Jurisdiction", { required: true }),
      T("instrument", "Legal instrument"),
      T("provision", "Exact provision"),
      S("record_kind", "Record kind", [["research_lead", "Research lead (unverified)"], ["documented", "Documented precedent"]]),
      V("instrument_status", "Instrument status", "instrument_status"),
      { name: "effective_date", label: "Effective date", kind: "date" },
      { name: "applicability_date", label: "Applicability date", kind: "date" },
      A("dates_note", "Dates note"),
      A("mechanism", "Mechanism"),
      A("implementation_results", "Implementation results"),
      A("enforcement", "Enforcement"),
      A("transferability", "EUMR transferability"),
      A("limits", "Limits"),
      A("provenance_note", "Provenance"),
    ],
  },
  requirement: {
    type: "requirement", table: "regulatory_requirements", label: "Regulatory requirement (crosswalk)", code: { prefix: "REQ", width: 3, sep: "-" }, titleField: "provision", path: (c) => `/regulations/crosswalk#${c}`,
    fields: [
      T("instrument", "Instrument", { required: true }),
      T("provision", "Article / annex / paragraph", { required: true }),
      A("description", "Requirement description"),
      VM("products", "Products", "product"),
      T("affected_actor", "Affected actor"),
      T("jurisdiction", "Jurisdiction"),
      { name: "applicability_date", label: "Applicability date", kind: "date" },
      A("dates_note", "Dates note"),
      V("instrument_status", "Instrument status", "instrument_status"),
      S("legal_review_status", "Legal review status", [["unreviewed", "Unreviewed"], ["in_review", "In review"], ["reviewed", "Reviewed"]]),
    ],
  },
  pilot: {
    type: "pilot", table: "pilots", label: "Pilot", code: { prefix: "PIL", width: 3, sep: "-" }, titleField: "title", path: (c) => `/pilots/${c}`,
    fields: [
      T("title", "Title", { required: true }),
      A("objective", "Objective"),
      VM("products", "Products", "product"),
      A("chain_configuration", "Chain configuration"),
      T("geography", "Geography"),
      A("scope", "Scope"),
      T("period_text", "Period"),
      A("design", "Design"),
      A("data_completeness", "Data completeness"),
      A("success_criteria", "Success criteria (agreed before the test where possible)"),
      A("results", "Results"),
      S("results_status", "Results status", [["not_reported", "Not reported"], ["reported_by_participant", "Reported by participant"], ["independently_verified", "Independently verified"]]),
      A("uncertainties", "Uncertainties"),
      A("assurance", "Assurance"),
      A("authority_involvement", "Authority involvement"),
      A("acceptance_scope", "Acceptance scope"),
      A("replication_limits", "Replication limits"),
      V("maturity", "Maturity", "maturity"),
      VM("evidence_quality", "Evidence type", "evidence_quality"),
      V("regulatory_status", "Regulatory status", "regulatory_status"),
      V("environmental_effect", "Environmental effectiveness", "environmental_effect"),
      S("publication_permission", "Publication permission", [["not_granted", "Not granted"], ["granted", "Granted"]]),
    ],
  },
  action: {
    type: "action", table: "investigation_actions", label: "Investigation action", code: { prefix: "ACT", width: 4, sep: "-" }, titleField: "question", path: () => `/actions`,
    fields: [
      { name: "issue_id", label: "Issue", kind: "issue" },
      A("question", "Question", { required: true }),
      A("proposed_test", "Proposed test"),
      { name: "assigned_community_id", label: "Assigned community", kind: "community" },
      T("evidence_holder", "Suggested evidence holder (role, not a person)"),
      S("priority", "Priority", [["high", "High"], ["medium", "Medium"], ["low", "Low"]]),
      S("status", "Status", [["open", "Open"], ["in_progress", "In progress"], ["done", "Done"], ["dropped", "Dropped"]]),
      { name: "due_date", label: "Due date (optional)", kind: "date" },
      A("outcome", "Outcome"),
    ],
  },
  organisation: {
    type: "organisation", table: "organisations", label: "Organisation / group", code: { prefix: "ORG", width: 3, sep: "-" }, titleField: "name", path: (c) => `/organisations/${c}`,
    fields: [
      T("name", "Name", { required: true }),
      S("entity_kind", "Entity kind", [["unreviewed", "Unreviewed"], ["organisation", "Specific organisation"], ["group", "Group of organisations"], ["cohort", "Cohort / category"]]),
      T("category", "Category"),
      T("geography", "Geography"),
      { name: "website", label: "Website (confirmed public link)", kind: "url" },
      T("engagement_status", "Engagement status (private)"),
      A("potential_contribution", "Potential contribution (private)"),
      { name: "public_attribution_permission", label: "Public attribution permitted", kind: "bool" },
    ],
  },
  challenge: {
    type: "challenge", table: "challenges", label: "Challenge", code: { prefix: "CH", width: 4, sep: "-" }, titleField: "statement", path: () => `/review`,
    fields: [
      T("target_field", "Challenged field / assessment"),
      A("statement", "Challenge statement", { required: true }),
      A("evidence", "Supporting evidence / source IDs"),
      A("proposed_correction", "Proposed correction"),
      A("conflict_declaration", "Conflict of interest declaration"),
      A("response", "Response"),
      S("disposition", "Disposition", [["open", "Open"], ["accepted", "Accepted"], ["rejected", "Rejected"], ["disagreement_documented", "Disagreement documented"], ["withdrawn", "Withdrawn"]]),
    ],
  },
};

export type ParseResult = { values: Record<string, unknown>; errors: string[] };

/** Validate submitted form data against the spec. Unknown fields are ignored (allow-list). */
export function parseEntityForm(spec: EntitySpec, form: FormData, vocab: VocabMap, isCreate: boolean): ParseResult {
  const values: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of spec.fields) {
    if (f.createOnly && !isCreate) continue;
    const raw = form.get(f.name);
    const s = typeof raw === "string" ? raw.trim() : "";
    switch (f.kind) {
      case "text": case "textarea":
        if (s.length > 20000) errors.push(`${f.label}: too long`);
        values[f.name] = s === "" ? null : s;
        break;
      case "ordinal":
        if (s === "") values[f.name] = null;
        else if (/^[1-4]$/.test(s)) values[f.name] = Number(s);
        else errors.push(`${f.label}: must be 1–4 or empty`);
        break;
      case "vocab":
        if (s === "") values[f.name] = f.name === "readiness" || f.name === "maturity" || f.name === "regulatory_status" ? "not_assessed" : null;
        else if (isValid(vocab, f.vocab!, s)) values[f.name] = s;
        else errors.push(`${f.label}: invalid value`);
        break;
      case "vocabMulti": {
        const all = form.getAll(f.name).map(String).filter((x) => x && x !== "not_assessed");
        const bad = all.filter((x) => !isValid(vocab, f.vocab!, x));
        if (bad.length) errors.push(`${f.label}: invalid value`);
        values[f.name] = [...new Set(all)];
        break;
      }
      case "select":
        if (s === "") break; // keep DB default / existing value
        if (f.options!.some(([v]) => v === s)) values[f.name] = s;
        else errors.push(`${f.label}: invalid value`);
        break;
      case "date":
        if (s === "") values[f.name] = null;
        else if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))) values[f.name] = s;
        else errors.push(`${f.label}: use YYYY-MM-DD`);
        break;
      case "bool":
        values[f.name] = s === "on" || s === "true";
        break;
      case "url":
        if (s === "") values[f.name] = null;
        else if (/^https?:\/\/[^\s]+$/i.test(s)) values[f.name] = s;
        else errors.push(`${f.label}: must be an http(s) URL`);
        break;
      case "list":
        values[f.name] = s === "" ? [] : [...new Set(s.split(/[,;]/).map((x) => x.trim()).filter(Boolean))];
        break;
      case "community": case "issue":
        if (s === "") values[f.name] = null;
        else if (/^[0-9a-f-]{36}$/.test(s)) values[f.name] = s;
        else errors.push(`${f.label}: invalid selection`);
        break;
    }
    if (f.required && (values[f.name] == null || values[f.name] === "")) errors.push(`${f.label} is required`);
  }
  return { values, errors };
}
