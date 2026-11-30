/** Allow-listed link types. Each link is its own record (own permissions) and requires read access to both ends. */
export type LinkSpec = {
  table: string;
  a: string;
  b: string;
  extra?: string[];
  enums?: Record<string, string[]>;
  fixed?: Record<string, string>;
};

const STANCE = { stance: ["supports", "contradicts", "context"] };
const COVERAGE = { coverage: ["not_assessed", "direct", "partial", "contextual"] };

export const LINKS: Record<string, LinkSpec> = {
  issue_source: { table: "issue_sources", a: "issue_id", b: "source_id", extra: ["locator", "context"] },
  sub_issue_source: { table: "sub_issue_sources", a: "sub_issue_id", b: "source_id", extra: ["locator", "context"] },
  solution_issue: { table: "solution_issue_links", a: "solution_id", b: "issue_id", extra: ["coverage", "mechanism", "assumptions", "limitations"], enums: COVERAGE },
  solution_sub_issue: { table: "solution_issue_links", a: "solution_id", b: "sub_issue_id", extra: ["coverage", "mechanism", "assumptions", "limitations"], enums: COVERAGE },
  solution_source: { table: "solution_sources", a: "solution_id", b: "source_id", extra: ["locator"] },
  solution_org: { table: "solution_organisations", a: "solution_id", b: "organisation_id", extra: ["role"], enums: { role: ["provider", "research_lead", "owner", "contributor"] }, fixed: { match_basis: "curator" } },
  evidence_issue: { table: "evidence_links", a: "evidence_id", b: "issue_id", extra: ["stance", "note"], enums: STANCE },
  evidence_sub_issue: { table: "evidence_links", a: "evidence_id", b: "sub_issue_id", extra: ["stance", "note"], enums: STANCE },
  evidence_solution: { table: "evidence_links", a: "evidence_id", b: "solution_id", extra: ["stance", "note"], enums: STANCE },
  evidence_pilot: { table: "evidence_links", a: "evidence_id", b: "pilot_id", extra: ["stance", "note"], enums: STANCE },
  evidence_precedent: { table: "evidence_links", a: "evidence_id", b: "precedent_id", extra: ["stance", "note"], enums: STANCE },
  evidence_source: { table: "evidence_sources", a: "evidence_id", b: "source_id", extra: ["locator"] },
  pilot_issue: { table: "pilot_issues", a: "pilot_id", b: "issue_id" },
  pilot_solution: { table: "pilot_solutions", a: "pilot_id", b: "solution_id" },
  precedent_issue: { table: "precedent_issue_links", a: "precedent_id", b: "issue_id", extra: ["rationale"] },
  precedent_source: { table: "precedent_sources", a: "precedent_id", b: "source_id", extra: ["locator"] },
  requirement_issue: { table: "requirement_issue_links", a: "requirement_id", b: "issue_id", extra: ["coverage_status", "rationale"], enums: { coverage_status: ["unreviewed", "mapped", "gap_identified", "not_applicable"] } },
  issue_link: { table: "issue_links", a: "from_issue_id", b: "to_issue_id", extra: ["relationship", "rationale"], enums: { relationship: ["dependency", "overlap", "interface"] } },
  issue_community: { table: "issue_communities", a: "issue_id", b: "community_id" },
  org_issue: { table: "organisation_issues", a: "organisation_id", b: "issue_id" },
  org_community: { table: "organisation_communities", a: "organisation_id", b: "community_id" },
  act_question: { table: "instrument_questions", a: "instrument_id", b: "sub_issue_id", extra: ["rationale"] },
  act_case: { table: "instrument_cases", a: "instrument_id", b: "case_id", extra: ["evidence_state", "note"], enums: { evidence_state: ["evidence_available", "missing_document", "arbitration_requested"] } },
  assignment_org: { table: "stakeholder_assignment_organisations", a: "assignment_id", b: "organisation_id", extra: ["matched_text"], fixed: { match_basis: "curator" } },
};
