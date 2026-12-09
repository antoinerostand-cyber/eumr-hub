import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { withUser, type Db } from "@/lib/db";
import { toCsv, toXlsx } from "@/lib/csv";
import { listActions, listEvidence, listIssues, listOrganisations, listPrecedents, listSolutions, listSources, subIssuesFor } from "@/lib/queries";
import { label, labels, loadVocab, type VocabMap } from "@/lib/vocab";
import { monthView, resolveMonth, stageTerms } from "@/lib/monthly";
import { backPlanning, CATEGORIES, MARGIN_MONTHS, STEP_MONTHS } from "@/lib/planning";
import { defaultYear, routeLabel, yearPlan } from "@/lib/yearPlan";

type Out = { headers: string[]; rows: unknown[][] };
type Builder = (db: Db, f: Record<string, string>, v: VocabMap) => Promise<Out>;

const VIEWS: Record<string, Builder> = {
  month: async () => ({ headers: [], rows: [] }), // handled by the shared monthly calculation below
  planning: async () => ({ headers: [], rows: [] }), // idem
  "year-plan": async () => ({ headers: [], rows: [] }), // idem
  issues: async (db, f) => {
    const rows = await listIssues(db, f);
    return {
      headers: ["Issue ID", "Title", "Lead community", "Impact 1–4", "Effort 1–4", "Evidence state", "What remains unproven", "Next test", "Assessment scope", "Investigation priority", "Sub-issues", "Solutions", "Sources", "Evidence items"],
      rows: rows.map((i) => [i.code, i.title, i.community, i.impact, i.effort, i.evidence_state, i.unproven, i.next_test, i.assessment_scope, i.investigation_priority, i.sub_count, i.solution_count, i.source_count, i.evidence_count]),
    };
  },
  "sub-issues": async (db, f, v) => {
    const issues = await listIssues(db, f);
    const subs = await subIssuesFor(db, issues.map((i) => i.id));
    return {
      headers: ["Sub-issue ID", "Parent ID", "Sub-issue", "Validation test / success criterion", "Readiness", "Solution maturity", "Evidence quality", "Regulatory status", "Potential contributors", "Assessment basis / limits"],
      rows: subs.map((s) => [s.code, s.parent_code, s.title, s.success_criterion, label(v, "readiness", s.readiness), label(v, "maturity", s.maturity), labels(v, "evidence_quality", s.evidence_quality), label(v, "regulatory_status", s.regulatory_status), s.potential_contributors, s.assessment_basis]),
    };
  },
  solutions: async (db, f, v) => {
    const rows = await listSolutions(db, f);
    return {
      headers: ["Solution ID", "Title", "Organisation / jurisdiction", "Type", "Research lead", "Maturity", "Evidence quality", "Regulatory status", "Environmental effect", "Issue IDs", "Source IDs", "Gap / next step"],
      rows: rows.map((s) => [s.code, s.title, s.provider_text, label(v, "solution_type", s.solution_type), s.is_research_lead ? "yes" : "no", label(v, "maturity", s.maturity), labels(v, "evidence_quality", s.evidence_quality), label(v, "regulatory_status", s.regulatory_status), label(v, "environmental_effect", s.environmental_effect), s.issue_codes, s.source_codes, s.gap_next_step]),
    };
  },
  sources: async (db, f, v) => {
    const rows = await listSources(db, f);
    return {
      headers: ["Source ID", "Publication date / edition", "Evidence type", "Title", "URL / reference", "Public source", "Scope and limitations", "Review status", "Cited by issues"],
      rows: rows.map((s) => [s.code, s.edition_text, s.source_type, s.title, s.uri ?? s.reference_note, s.is_public_source ? "yes" : "no", s.limitations, label(v, "source_review", s.review_state), s.issue_codes]),
    };
  },
  evidence: async (db, f, v) => {
    const rows = await listEvidence(db, f);
    return { headers: ["Evidence ID", "Claim", "Provenance", "Evidence type", "Locator", "Limitations", "Source IDs", "Issue IDs", "Access"], rows: rows.map((e) => [e.code, e.claim, e.provenance, labels(v, "evidence_quality", e.evidence_quality), e.locator, e.limitations, e.source_codes, e.issue_codes, e.access_level]) };
  },
  organisations: async (db, f) => {
    const rows = await listOrganisations(db, f);
    return { headers: ["ID", "Organisation / group", "Entity kind", "Category", "Communities", "Issue IDs (workbook)", "Engagement status (private)", "Personal data"], rows: rows.map((o) => [o.code, o.name, o.entity_kind, o.category, o.communities, o.issue_ids_raw, o.engagement_status, o.contains_personal_data ? "yes" : "no"]) };
  },
  roles: async (db, f, v) => {
    const rows = (await db.query(`select i.code as issue_code, a.role, a.candidate_text, a.engagement_status, a.contribution from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id
      where ($1 = '' or a.role = $1) and ($2 = '' or i.code = $2) order by i.code, a.role`, [f.role ?? "", f.issue ?? ""])).rows;
    return { headers: ["Issue ID", "Stakeholder role", "Candidate organisations / groups", "Engagement status", "Contribution / question"], rows: rows.map((r) => [r.issue_code, label(v, "stakeholder_role", r.role), r.candidate_text, r.engagement_status, r.contribution]) };
  },
  regulations: async (db, f, v) => {
    const rows = await listPrecedents(db, f);
    return { headers: ["ID", "Jurisdiction", "Record kind", "Instrument", "Provision", "Instrument status", "Transferability", "Issue IDs"], rows: rows.map((p) => [p.code, p.jurisdiction, p.record_kind, p.instrument, p.provision, label(v, "instrument_status", p.instrument_status), p.transferability, p.issue_codes]) };
  },
  actions: async (db, f) => {
    const rows = await listActions(db, f);
    return { headers: ["Action ID", "Issue ID", "Question", "Proposed test", "Evidence holder", "Priority", "Status", "Due date", "Outcome"], rows: rows.map((a) => [a.code, a.issue_code, a.question, a.proposed_test, a.evidence_holder, a.priority, a.status, a.due_date ? new Date(a.due_date).toISOString().slice(0, 10) : "", a.outcome]) };
  },
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ view: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorised", { status: 401 });
  const { view } = await params;
  const builder = VIEWS[view];
  if (!builder) return new NextResponse("Not found", { status: 404 });
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const f: Record<string, string> = {};
  for (const [k, val] of sp.entries()) if (k !== "format" && val) f[k] = val.slice(0, 200);
  const out = await withUser(user.id, async (db) => {
    const v = await loadVocab(db);
    if (view === "month") {
      // same calculation path as the charts, narrative and PDF
      const m = await resolveMonth(db, f.month, user.roles);
      if (!m.period) return { headers: ["No review month available"], rows: [], preamble: [] as string[] };
      const mv = await monthView(db, m.period);
      const t = await stageTerms(db);
      const sl = (c: string) => t.stages.find((x) => x.code === c)?.label ?? c;
      await db.query("select app.log_event('export', 'month', null, jsonb_build_object('period', $1::text, 'rows', $2::int))", [mv.period, mv.rows.length]);
      return {
        headers: ["Period", "Question ID", "Issue ID", "Lead community", "Question", "Success criterion", "Status", "Setting", "What we observed", "What to check next",
          "Previous period", "Previous status", "Movement", "Note", "Sources", "Review date", "Owner"],
        rows: mv.rows.map((r) => [mv.period, r.code, r.parent, r.community, r.title, r.criterion, sl(r.stage), r.obs?.setting, r.obs?.observed_milestone, r.obs?.next_milestone,
          mv.prevPeriod, r.prev ? sl(r.prev.readiness ?? "X") : "", r.comparison, r.obs?.movement_note, r.obs?.sources, r.obs?.review_date, r.obs?.owner_name ?? r.obs?.owner_text ?? ""]),
        preamble: [
          `Period ${mv.period}${mv.status === "draft" ? " (DRAFT)" : ""}; compared with ${mv.prevPeriod}${mv.prevStatus ? "" : " (no review on record)"}. Coverage: ${mv.assessed}/${mv.total} questions reviewed.`,
          `Status: ${t.stages.map((s) => `${s.label} ${mv.stageCounts[s.code] ?? 0}`).join(" · ")}`,
          `Movement: ${Object.entries(mv.comparisons).map(([k, n]) => `${k} ${n}`).join(" · ")}`,
        ],
      };
    }
    if (view === "year-plan") {
      const m = await resolveMonth(db, f.month, user.roles);
      if (!m.period) return { headers: ["No review month available"], rows: [], preamble: [] as string[] };
      const year = /^20\d\d$/.test(f.year ?? "") ? Number(f.year) : defaultYear(m.period);
      const y = await yearPlan(db, m.period, year);
      const t = await stageTerms(db);
      const sl = (c: string) => t.stages.find((x) => x.code === c)?.label ?? c;
      await db.query("select app.log_event('export', 'year-plan', null, jsonb_build_object('period', $1::text, 'year', $2::int, 'rows', $3::int))", [y.period, y.year, y.steps.length]);
      const q = (d: string) => (d.startsWith(`${y.year}-`) ? `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}` : d < `${y.year}-` ? `before ${y.year}` : `after ${y.year}`);
      return {
        headers: ["Quarter of start", "Question ID", "Issue ID", "Question", `Status ${y.period}`, "Action", "From", "To", "Start", "End", "Resolve by", "Deadline", "Article", "Ends after resolve-by", "Validation route", "Linked pilots", "No pilot linked"],
        rows: [...y.steps].sort((a, b) => a.start.localeCompare(b.start) || a.code.localeCompare(b.code)).map((s) => [q(s.start), s.code, s.parent, s.title, sl(s.status), s.label, sl(s.from), sl(s.to), s.start, s.end, s.needBy, s.deadline, s.article,
          s.late ? "yes" : "", s.kind === "validate" ? routeLabel(s.route) : "", s.pilots.join(", "), s.missingPilot ? "yes" : ""]),
        preamble: [
          `Year plan ${y.year} from the review month ${y.period}${y.status === "draft" ? " (DRAFT)" : ""}. Steps to launch: ${y.quarters.map((x) => `${x.label} ${x.launches}`).join(" · ")}. Pilots missing: ${y.missingPilots.length}. Cannot be resolved in time: ${y.lateQuestions.length}.`,
          `Default step durations (months): ${Object.entries(STEP_MONTHS).map(([s, n]) => `${sl(s)} ${n}`).join(", ")}; resolve by = deadline − ${MARGIN_MONTHS} months. Late questions planned as early as possible.`,
        ],
      };
    }
    if (view === "planning") {
      const m = await resolveMonth(db, f.month, user.roles);
      if (!m.period) return { headers: ["No review month available"], rows: [], preamble: [] as string[] };
      const p = await backPlanning(db, m.period);
      const t = await stageTerms(db);
      const sl = (c: string) => t.stages.find((x) => x.code === c)?.label ?? c;
      const cl = (c: string) => CATEGORIES.find(([k]) => k === c)?.[1] ?? c;
      await db.query("select app.log_event('export', 'planning', null, jsonb_build_object('period', $1::text, 'rows', $2::int))", [p.period, p.rows.length]);
      return {
        headers: ["Period", "Question ID", "Issue ID", "Question", "Status", "Deadline", "Article", "Obligation", "Deadline link", "Resolve by", "Time needed (months)", "Start at the latest", "Margin (months)", "Category"],
        rows: p.rows.map((r) => [p.period, r.code, r.parent, r.title, sl(r.status), r.deadline?.date ?? "", r.deadline?.article ?? "", r.deadline?.obligation ?? "",
          r.deadline ? (r.deadline.proposed ? "proposed" : "validated") : "", r.needBy ?? "", r.category === "resolved" ? "" : r.remaining, r.latestStart ?? "",
          r.margin ?? "", cl(r.category)]),
        preamble: [
          `Back-planning ${p.period}${p.status === "draft" ? " (DRAFT)" : ""}; reference date ${p.ref}. ${CATEGORIES.map(([c, l]) => `${l} ${p.counts[c]}`).join(" · ")}`,
          `Resolve by = earliest linked deadline − ${MARGIN_MONTHS} months. Default step durations (months): ${Object.entries(STEP_MONTHS).map(([s, n]) => `${sl(s)} ${n}`).join(", ")}. Agreed-text dates are not binding until published in the OJ.`,
        ],
      };
    }
    const o = await builder(db, f, v);
    await db.query("select app.log_event('export', $1, null, jsonb_build_object('rows', $2::int, 'format', $3::text))", [view, o.rows.length, format]);
    return o;
  });
  const stamp = new Date().toISOString();
  const preamble = [
    `EUMR Implementation Knowledge Hub – ${view} export (CONFIDENTIAL – authorised internal use only)`,
    ...((out as { preamble?: string[] }).preamble ?? []),
    `Generated ${stamp} for ${user.displayName}. Contains only records this user is authorised to read.`,
    `Filters: ${Object.entries(f).map(([k, val]) => `${k}=${val}`).join("; ") || "none"}`,
    "Provisional working assessment; not a legal compliance determination.",
  ];
  const name = `eumr-${view}-${stamp.slice(0, 10)}.${format}`;
  const common = { "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "xlsx") {
    const buf = await toXlsx(view, out.headers, out.rows, preamble);
    return new NextResponse(new Uint8Array(buf), { headers: { ...common, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
  }
  return new NextResponse(toCsv(out.headers, out.rows, preamble), { headers: { ...common, "Content-Type": "text/csv; charset=utf-8" } });
}
