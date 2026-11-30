/**
 * Full register export in the v04 workbook format (same sheet names and column headers as
 * RP_EUMR_Monthly_Implementation_Tracker_v04). The platform is the source of record; this workbook is a
 * readable copy that the importer can read back (re-importing it changes nothing).
 *
 * Runs through whatever connection it is given: in the app this is `withUser()`, so row-level security
 * decides what is exported — a user only ever exports the records they can read.
 */
type Q = { query: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }> };
type Row = Record<string, unknown>;

export type SheetSpec = { name: string; headers: string[]; rows: unknown[][]; widths?: number[]; idColumns?: number };

const iso = (d: unknown): string | null => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));

async function rows(db: Q, sql: string, params: unknown[] = []): Promise<Row[]> {
  return (await db.query<Row>(sql, params)).rows;
}

export async function buildRegisterSheets(db: Q, opts: { exportedBy?: string; workspace?: string } = {}): Promise<SheetSpec[]> {
  const ws = opts.workspace ?? ((await db.query<{ w: string }>("select app.current_ws() as w")).rows[0]?.w ?? "og");
  if (ws === "coal") return buildCoalSheets(db, opts);
  const terms = await rows(db, "select vocab, code, label, fill, text_color, definition, sort_order from app.vocab_terms order by vocab, sort_order, code");
  const label = (vocab: string, code: unknown) => (code == null ? null : (terms.find((t) => t.vocab === vocab && t.code === code)?.label as string) ?? String(code));
  const firstLabel = (vocab: string, codes: unknown) => (Array.isArray(codes) && codes.length ? label(vocab, codes[0]) : null);

  // ---------------------------------------------------------------- Issue Register
  const issues = await rows(db, `select i.*, c.name as community from app.issues i left join app.communities c on c.id = i.lead_community_id where i.workspace = 'og' order by i.code`);
  const issueSources = await rows(db, `select i.code as issue, s.code as source from app.issue_sources x join app.issues i on i.id = x.issue_id join app.sources s on s.id = x.source_id where i.workspace = 'og' order by s.code`);
  const status = (r: Row) => (r.active === false ? `Retired — ${r.retired_note ?? ""}`.trim() : "Active");
  const issueSheet: SheetSpec = {
    name: "Issue Register",
    headers: ["Issue ID", "Original issue title", "Lead community", "Original definition", "Impact 1–4 (baseline)", "Effort 1–4 (baseline)",
      "27 Nov issue-level readiness (historical)", "18 Nov evidence state", "18 Nov evidence collected", "What remains unproven",
      "Next evidence to collect", "Baseline source IDs", "Review date", "Review state", "27 Nov update / proposed focus",
      "Assessment scope", "Assessment status", "Investigation priority", "Status"],
    rows: issues.map((i) => [i.code, i.title, i.community, i.definition, i.impact, i.effort, label("readiness", i.readiness), i.evidence_state,
      i.evidence_narrative, i.unproven, i.next_test, issueSources.filter((x) => x.issue === i.code).map((x) => x.source).join(", ") || null,
      null, i.review_state_text, i.baseline_update, i.assessment_scope, label("assessment_status", i.assessment_status), i.investigation_priority, status(i)]),
    widths: [9, 40, 24, 50, 10, 10, 20, 30, 50, 50, 50, 18, 12, 20, 50, 30, 24, 20, 30],
  };

  // ---------------------------------------------------------------- Sub Issues (active taxonomy) and Baseline Sub Issues (legacy)
  const subs = await rows(db, `select s.*, i.code as parent, c.name as community from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
    left join app.communities c on c.id = s.lead_community_id where s.workspace = 'og' order by s.code`);
  const lineage = await rows(db, `select l.*, lg.code as legacy, lg.title as legacy_title, lg.success_criterion as legacy_test, ac.code as active
    from app.sub_issue_lineage l join app.sub_issues lg on lg.id = l.legacy_sub_issue_id join app.sub_issues ac on ac.id = l.active_sub_issue_id order by lg.code`);
  const subSources = await rows(db, `select si.code as sub, si.taxonomy_version as v, s.code as source from app.sub_issue_sources x
    join app.sub_issues si on si.id = x.sub_issue_id join app.sources s on s.id = x.source_id order by s.code`);
  const active = subs.filter((s) => s.taxonomy_version === "v03");
  const legacy = subs.filter((s) => s.taxonomy_version === "v02");
  const activeSheet: SheetSpec = {
    name: "Sub Issues",
    headers: ["Sub-issue ID", "Issue ID", "Lead community", "Sub-issue", "Success criterion", "Status code", "Readiness label",
      "Evidence quality / basis", "Regulatory status (recorded)", "Assessment and remaining evidence", "Review source URLs",
      "Legacy sub-issue IDs", "Review date", "Potential contributors", "Status"],
    rows: active.map((s) => [s.code, s.parent, s.community, s.title, s.success_criterion, s.full_test_code, label("full_test", s.full_test_code),
      s.evidence_basis, s.regulatory_status_text, s.assessment_text, s.source_urls,
      lineage.filter((l) => l.active === s.code).map((l) => l.legacy).join(", ") || s.legacy_ids_raw, iso(s.review_date), s.potential_contributors, status(s)]),
    widths: [10, 8, 24, 50, 50, 8, 22, 30, 30, 50, 40, 14, 12, 30, 30],
  };
  const legacySheet: SheetSpec = {
    name: "Baseline Sub Issues",
    headers: ["Sub-issue ID", "Parent ID", "Lead community", "Proposed sub-issue", "Proposed validation test / success criterion",
      "Provisional readiness", "Solution maturity", "Evidence quality", "Regulatory status", "Potential contributors",
      "Source IDs (context)", "Assessment basis / limits", "Review date"],
    rows: legacy.map((s) => [s.code, s.parent, s.community, s.title, s.success_criterion, label("readiness", s.readiness), label("maturity", s.maturity),
      firstLabel("evidence_quality", s.evidence_quality), label("regulatory_status", s.regulatory_status), s.potential_contributors,
      subSources.filter((x) => x.sub === s.code && x.v === "v02").map((x) => x.source).join(", ") || null, s.assessment_basis, iso(s.review_date)]),
    widths: [10, 8, 24, 50, 50, 20, 22, 26, 24, 30, 18, 40, 12],
  };
  const crosswalk: SheetSpec = {
    name: "Review Crosswalk",
    headers: ["Legacy ID", "v03 ID", "Original title", "Original test", "27 Nov label (review terminology)", "First review", "Final v03 code", "Final reasoning", "Sources"],
    rows: lineage.map((l) => [l.legacy, l.active, l.legacy_title, l.legacy_test, l.label_27nov, l.first_review, l.final_code, l.reasoning, l.sources]),
    widths: [10, 10, 40, 40, 22, 30, 10, 50, 40],
  };

  // ---------------------------------------------------------------- Monthly History (every current observation, all months)
  const obs = await rows(db, `select o.*, s.code, m.status as month_status from app.observations o join app.sub_issues s on s.id = o.sub_issue_id
    left join app.review_months m on m.period = o.period and m.workspace = o.workspace where o.is_current and o.workspace = 'og' order by o.period, s.code`);
  const history: SheetSpec = {
    name: "Monthly History",
    headers: ["Period key (YYYY-MM|ID)", "Implementation code", "Evidence setting", "Observed implementation milestone", "Next observable milestone",
      "Full-test code", "Evidence basis", "Regulatory status recorded", "Sources (restricted records stay private)", "Review date", "Movement note",
      "Review owner (optional)", "Change kind", "Event date", "Component verdicts", "Month status", "Status"],
    rows: obs.map((o) => [`${o.period}|${o.code}`, o.impl_code, o.setting, o.observed_milestone, o.next_milestone, o.full_test_code, o.evidence_basis,
      o.regulatory_status_text, o.sources, iso(o.review_date), o.movement_note, o.owner_text, o.change_kind, iso(o.event_date),
      o.component_verdicts ? JSON.stringify(o.component_verdicts) : null, o.month_status ?? "closed", label("readiness", o.readiness)]),
    widths: [16, 10, 24, 50, 50, 10, 30, 30, 40, 12, 40, 20, 16, 12, 30, 10],
  };

  // ---------------------------------------------------------------- dictionaries
  const guide: SheetSpec = {
    name: "Monthly Guide",
    headers: ["Code", "Label", "Fill", "Text", "What earns this status"],
    rows: terms.filter((t) => t.vocab === "impl_stage").map((t) => [t.code, t.label, t.fill, t.text_color, t.definition]),
    widths: [8, 30, 10, 10, 80],
  };
  const statusKey: SheetSpec = {
    name: "Status Key",
    headers: ["Code", "Display label", "Fill HEX", "Text HEX", "Decision rule"],
    rows: terms.filter((t) => t.vocab === "full_test").map((t) => [t.code, t.label, t.fill, t.text_color, t.definition]),
    widths: [8, 30, 10, 10, 80],
  };

  // ---------------------------------------------------------------- stakeholders, organisations, solutions, sources
  const roles = await rows(db, `select a.*, i.code as issue, c.name as community, r.import_key, r.created_at from app.stakeholder_assignments a
    join app.issues i on i.id = a.issue_id left join app.communities c on c.id = i.lead_community_id join app.records r on r.id = a.id where i.workspace = 'og'`);
  const ord = (r: Row) => Number(String(r.import_key ?? "").split("|")[2] ?? "") || 1e9;
  roles.sort((a, b) => String(a.issue).localeCompare(String(b.issue)) || String(a.role).localeCompare(String(b.role)) || ord(a) - ord(b)
    || +new Date(a.created_at as string) - +new Date(b.created_at as string));
  const roleSheet: SheetSpec = {
    name: "Stakeholder Roles",
    headers: ["Issue ID", "Lead community", "Stakeholder role", "Candidate organisations / groups", "Engagement status", "Contribution / question"],
    rows: roles.map((r) => [r.issue, r.community, label("stakeholder_role", r.role), r.candidate_text, r.engagement_status, r.contribution]),
    widths: [8, 24, 22, 50, 20, 60],
  };
  const orgs = await rows(db, `select o.* from app.organisations o join app.records r on r.id = o.id where o.workspace = 'og' order by r.source_row nulls last, o.name`);
  const orgSheet: SheetSpec = {
    name: "Organisations",
    headers: ["Organisation / group", "Category", "Relevant communities", "Issue IDs", "Potential contribution", "Engagement status"],
    rows: orgs.map((o) => [o.name, o.category, o.communities_raw, o.issue_ids_raw, o.potential_contribution, o.engagement_status]),
    widths: [40, 24, 30, 24, 60, 20],
  };
  const sols = await rows(db, `select s.*,
      (select string_agg(i.code, ', ' order by i.code) from app.solution_issue_links l join app.issues i on i.id = l.issue_id where l.solution_id = s.id) as issue_codes,
      (select string_agg(x.code, ', ' order by x.code) from app.solution_sources ss join app.sources x on x.id = ss.source_id where ss.solution_id = s.id) as source_codes
    from app.solutions s where s.workspace = 'og' order by s.code`);
  const solSheet: SheetSpec = {
    name: "Solutions and Pilots",
    headers: ["Solution ID", "Organisation / jurisdiction", "Solution / research lead", "Issue IDs", "Type", "Maturity", "Evidence quality",
      "Regulatory status", "Source IDs", "Evidence gap / next step"],
    rows: sols.map((s) => [s.code, s.provider_text, s.title, s.issue_codes, label("solution_type", s.solution_type), label("maturity", s.maturity),
      firstLabel("evidence_quality", s.evidence_quality), label("regulatory_status", s.regulatory_status), s.source_codes, s.gap_next_step]),
    widths: [10, 30, 40, 24, 22, 24, 26, 24, 18, 60],
  };
  const sources = await rows(db, "select * from app.sources where workspace = 'og' order by code");
  const srcSheet: SheetSpec = {
    name: "Sources",
    headers: ["Source ID", "Date / version", "Evidence type", "Source title", "URL / reference", "Scope and limitations", "Review status"],
    rows: sources.map((s) => [s.code, s.edition_text, s.source_type, s.title, s.uri ?? s.reference_note, s.limitations, label("source_review", s.review_state)]),
    widths: [8, 18, 24, 50, 50, 50, 30],
  };

  const info: SheetSpec = {
    name: "Export Info",
    headers: ["Field", "Value"],
    rows: [
      ["Exported from", "EUMR Implementation Knowledge Hub (private) — Oil & Gas workspace"],
      ["Exported at", new Date().toISOString()],
      ["Exported by", opts.exportedBy ?? "command line (owner role)"],
      ["Scope", "Only the records the exporting account is allowed to read. Restricted records are left out, not blanked."],
      ["Source of record", "The platform database. This workbook is a copy; edit in the platform, not here."],
      ["Re-import", "The importer reads this workbook (same sheets and headers as v04). Re-importing an unchanged export changes nothing."],
      ["Counts", `${issues.filter((i) => i.active !== false).length} active issues · ${active.filter((q) => q.active !== false).length} active questions · ${legacy.length} legacy questions · ${obs.length} monthly observations · ${sources.length} sources`],
    ],
    widths: [20, 110],
  };

  return [info, history, guide, activeSheet, statusKey, crosswalk, issueSheet, roleSheet, orgSheet, solSheet, srcSheet, legacySheet].map((s) => ({ idColumns: 2, ...s }));
}

/** Coal workspace: the sheets and columns of the coal register (RP_EUMR_Coal_Implementation_Register), re-importable. */
async function buildCoalSheets(db: Q, opts: { exportedBy?: string }): Promise<SheetSpec[]> {
  const terms = await rows(db, "select vocab, code, label, fill, text_color from app.vocab_terms where vocab in ('impl_stage','full_test','stakeholder_role','readiness') order by vocab, sort_order");
  const label = (vocab: string, code: unknown) => (terms.find((t) => t.vocab === vocab && t.code === code)?.label as string) ?? (code as string);
  const wsRow = (await rows(db, "select verdict_notes, briefing from app.workspaces where key = 'coal'"))[0] ?? {};
  const notes = (wsRow.verdict_notes ?? { stages: {}, verdicts: {} }) as { stages: Record<string, string>; verdicts: Record<string, string> };
  const issues = await rows(db, `select i.*, c.name as community from app.issues i left join app.communities c on c.id = i.lead_community_id where i.workspace = 'coal' order by i.code`);
  const subs = await rows(db, `select s.*, i.code as parent, c.name as community,
      (select string_agg(x.code, ' ' order by x.code) from app.sub_issue_sources l join app.sources x on x.id = l.source_id where l.sub_issue_id = s.id) as source_ids
    from app.sub_issues s join app.issues i on i.id = s.parent_issue_id left join app.communities c on c.id = s.lead_community_id
    where s.workspace = 'coal' and s.taxonomy_version = 'v03' order by s.code`);
  const obs = await rows(db, `select o.*, s.code from app.observations o join app.sub_issues s on s.id = o.sub_issue_id where o.is_current and o.workspace = 'coal' order by o.period, s.code`);
  const roles = await rows(db, `select a.*, i.code as issue, r.import_key, r.created_at,
      (select o.code from app.stakeholder_assignment_organisations m join app.organisations o on o.id = m.organisation_id where m.assignment_id = a.id limit 1) as org_id
    from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id join app.records r on r.id = a.id where i.workspace = 'coal'`);
  const ord = (r: Row) => Number(String(r.import_key ?? "").split("|")[3] ?? "") || 1e9;
  roles.sort((a, b) => String(a.issue).localeCompare(String(b.issue)) || String(a.role).localeCompare(String(b.role)) || ord(a) - ord(b) || +new Date(a.created_at as string) - +new Date(b.created_at as string));
  const orgs = await rows(db, `select o.* from app.organisations o join app.records r on r.id = o.id where o.workspace = 'coal' order by r.source_row nulls last, o.code`);
  const regs = await rows(db, `select p.*, (select string_agg(i.code, ', ' order by i.code) from app.precedent_issue_links l join app.issues i on i.id = l.issue_id where l.precedent_id = p.id) as issue_codes,
      (select string_agg(x.code, ' ' order by x.code) from app.precedent_sources l join app.sources x on x.id = l.source_id where l.precedent_id = p.id) as source_ids
    from app.regulatory_precedents p join app.records r on r.id = p.id where p.workspace = 'coal' order by r.source_row nulls last, p.code`);
  const sols = await rows(db, `select s.*, (select string_agg(i.code, ' ' order by i.code) from app.solution_issue_links l join app.issues i on i.id = l.issue_id where l.solution_id = s.id) as issue_codes,
      (select string_agg(x.code, ' ' order by x.code) from app.solution_sources l join app.sources x on x.id = l.source_id where l.solution_id = s.id) as source_ids
    from app.solutions s where s.workspace = 'coal' order by s.code`);
  const sources = await rows(db, `select s.* from app.sources s join app.records r on r.id = s.id where s.workspace = 'coal' order by r.source_row nulls last, s.code`);
  const sheets: SheetSpec[] = [
    { name: "Export Info", headers: ["Field", "Value"], widths: [20, 110], rows: [
      ["Exported from", "EUMR Implementation Knowledge Hub (private) — Coal workspace"], ["Exported at", new Date().toISOString()],
      ["Exported by", opts.exportedBy ?? "command line (owner role)"],
      ["Scope", "Only the records the exporting account is allowed to read. Restricted records are left out, not blanked."],
      ["Source of record", "The platform database. This workbook is a copy in the coal register format; edit in the platform."],
      ["Counts", `${issues.length} issues · ${subs.length} questions · ${obs.length} monthly observations · ${sources.length} sources`]] },
    { name: "Issue Register", headers: ["Issue ID", "Issue title", "Lead community", "Definition", "Scope / instrument", "Workspace"], widths: [8, 50, 26, 70, 40, 10],
      rows: issues.map((i) => [i.code, i.title, i.community, i.definition, i.assessment_scope, "coal"]) },
    { name: "Sub Issues", headers: ["Sub-issue ID", "Parent ID", "Lead community", "Question", "Success criterion", "Baseline full-test code", "Scope", "Source IDs", "Workspace"], widths: [10, 8, 26, 55, 60, 10, 40, 18, 10],
      rows: subs.map((q) => [q.code, q.parent, q.community, q.title, q.success_criterion, q.full_test_code, q.scope_text, q.source_ids, "coal"]) },
    { name: "Monthly History", widths: [16, 10, 26, 55, 55, 10, 36, 36, 18, 12, 30, 18, 10, 50, 16, 12],
      headers: ["Period key (YYYY-MM|ID)", "Implementation code", "Evidence setting", "Observed implementation milestone", "Next observable milestone", "Full-test code", "Evidence basis",
        "Regulatory status recorded", "Source IDs", "Review date", "Movement note", "Review owner (optional)", "Sub-issue ID", "Source URLs", "Change kind", "Event date", "Status"],
      rows: obs.map((o) => [`${o.period}|${o.code}`, o.impl_code, o.setting, o.observed_milestone, o.next_milestone, o.full_test_code, o.evidence_basis, o.regulatory_status_text,
        o.source_ids, iso(o.review_date), o.movement_note, o.owner_text, o.code, o.sources, o.change_kind, iso(o.event_date), label("readiness", o.readiness)]) },
    { name: "Stakeholder Roles", headers: ["Issue ID", "Stakeholder role", "Organisation ID", "Organisation / group", "Assignment status / scope", "Source IDs"], widths: [8, 22, 12, 40, 50, 16],
      rows: roles.map((r) => [r.issue, label("stakeholder_role", r.role), r.org_id, r.candidate_text, r.contribution, r.source_ids]) },
    { name: "Organisations", headers: ["Organisation ID", "Organisation / group", "Role and engagement boundary", "Source IDs"], widths: [12, 45, 70, 16],
      rows: orgs.map((o) => [o.code, o.name, o.potential_contribution, o.source_ids]) },
    { name: "Regulations", headers: ["Jurisdiction / topic", "Instrument / locator", "Practical requirement or precedent", "Date, status and next check", "Issues", "Source IDs"], widths: [26, 34, 70, 50, 20, 16],
      rows: regs.map((p) => [p.jurisdiction, p.instrument, p.mechanism, p.dates_note, p.issue_codes, p.source_ids]) },
    { name: "Solutions and Pilots", headers: ["Solution ID", "Organisation / project", "Mechanism", "Issue IDs", "Evidence type", "Evidence limit / next step", "Source IDs"], widths: [10, 30, 40, 20, 22, 60, 16],
      rows: sols.map((s2) => [s2.code, s2.provider_text, s2.title, s2.issue_codes, s2.evidence_type_text, s2.gap_next_step, s2.source_ids]) },
    { name: "Sources", headers: ["Source ID", "Issuer", "Source title", "Locator / claim supported", "Evidence type", "URL", "Review date"], widths: [10, 26, 50, 50, 22, 50, 12],
      rows: sources.map((x) => [x.code, x.issuer, x.title, x.locator, x.source_type, x.uri ?? x.reference_note, iso(x.review_date)]) },
    { name: "Monthly Guide", headers: ["Code", "Implementation stage", "Fill", "Text", "Decision criterion"], widths: [8, 30, 10, 10, 80],
      rows: terms.filter((t) => t.vocab === "impl_stage").map((t) => [t.code, t.label, t.fill, t.text_color, notes.stages?.[t.code as string] ?? null]) },
    { name: "Status Key", headers: ["Code", "Full-test verdict", "Coal interpretation"], widths: [8, 34, 80],
      rows: [...terms.filter((t) => t.vocab === "full_test" && t.code !== "NA"), ...terms.filter((t) => t.vocab === "full_test" && t.code === "NA")].map((t) => [t.code, t.label, notes.verdicts?.[t.code as string] ?? null]) },
    { name: "Synthèse FR", headers: ["Sujet", "Lecture et priorité"], widths: [30, 120],
      rows: ((wsRow.briefing ?? []) as { topic: string; text: string }[]).map((b) => [b.topic, b.text]) },
  ];
  return sheets.map((x) => ({ idColumns: 2, ...x }));
}

/** Writes the sheets with ExcelJS: header styling, frozen header row, filters, text cells (leading zeros kept). */
export async function registerWorkbook(sheets: SheetSpec[]): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "EUMR Knowledge Hub (private prototype)";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", ySplit: 1 }] });
    const hr = ws.addRow(s.headers);
    hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
    hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3A5F" } };
    hr.alignment = { vertical: "middle", wrapText: true };
    for (const r of s.rows) {
      const row = ws.addRow(r.map((v) => {
        if (v == null || v === "") return null;
        if (typeof v === "number") return v;
        // stored as a string cell (never a formula), so text such as "=..." stays inert and re-imports unchanged
        return String(v);
      }));
      row.alignment = { vertical: "top", wrapText: true };
      row.eachCell((cell) => { if (typeof cell.value === "string") cell.numFmt = "@"; });
    }
    s.widths?.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.headers.length } };
    // colour the stage / verdict dictionaries like the original workbook
    if (s.name === "Monthly Guide" || (s.name === "Status Key" && s.headers[2] === "Fill HEX")) {
      ws.eachRow((row, n) => {
        if (n === 1) return;
        const fill = String(row.getCell(3).value ?? "").replace("#", ""), text = String(row.getCell(4).value ?? "").replace("#", "");
        if (/^[0-9a-f]{6}$/i.test(fill)) row.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + fill.toUpperCase() } };
        if (/^[0-9a-f]{6}$/i.test(text)) row.getCell(2).font = { color: { argb: "FF" + text.toUpperCase() } };
      });
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function registerFileName(d = new Date(), ws = "og"): string {
  return `EUMR_${ws === "coal" ? "Coal_" : ""}Register_export_${d.toISOString().slice(0, 10)}.xlsx`;
}
