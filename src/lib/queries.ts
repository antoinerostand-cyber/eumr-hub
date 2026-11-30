/**
 * Read queries. Every query runs under RLS (withUser), so results, counts, joins and search
 * contain only records the current user may read. Counts in sub-selects are also RLS-filtered.
 */
import type { Db } from "./db";

export type Filters = Record<string, string | undefined>;
const arr = (v: string | undefined) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

// ------------------------------------------------------------------ communities
export async function listCommunities(db: Db) {
  return (await db.query(`select c.*, (select count(*) from app.issues i where i.lead_community_id = c.id and i.workspace = app.current_ws() and i.active)::int as issue_count
    from app.communities c order by c.name`)).rows;
}

// ------------------------------------------------------------------ issues
export const ISSUE_SORTS: Record<string, string> = {
  code: "i.code", impact: "i.impact desc nulls last, i.code", effort: "i.effort desc nulls last, i.code",
  readiness: "rt.sort_order, i.code", community: "c.name, i.code",
};

export async function listIssues(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.community) add("c.code = any(?::text[])", arr(f.community));
  if (f.readiness) add("i.readiness = any(?::text[])", arr(f.readiness));
  if (f.impact) add("i.impact = any(?::int[])", arr(f.impact).map(Number));
  if (f.effort) add("i.effort = any(?::int[])", arr(f.effort).map(Number));
  if (f.review) add("r.review_status = any(?::text[])", arr(f.review));
  if (f.codes) add("i.code = any(?::text[])", arr(f.codes));
  if (f.regulatory) add("exists (select 1 from app.sub_issues s where s.parent_issue_id = i.id and s.regulatory_status = any(?::text[]))", arr(f.regulatory));
  if (f.maturity) add("exists (select 1 from app.sub_issues s where s.parent_issue_id = i.id and s.maturity = any(?::text[]))", arr(f.maturity));
  if (f.product) add("i.products && ?::text[]", arr(f.product));
  if (f.q) add("(i.fts @@ websearch_to_tsquery('english', ?) or i.code = trim(?))", f.q);
  const order = ISSUE_SORTS[f.sort ?? "code"] ?? ISSUE_SORTS.code;
  const sql = `
    select i.id, i.code, i.title, i.definition, i.impact, i.effort, i.readiness, i.readiness_approval, i.evidence_state,
           i.unproven, i.next_test, i.investigation_priority, i.assessment_scope, i.products,
           c.code as community_code, c.name as community, r.review_status,
           (select count(*) from app.sub_issues s where s.parent_issue_id = i.id and s.taxonomy_version = app.active_taxonomy() and s.active)::int as sub_count,
           (select count(*) from app.solution_issue_links l where l.issue_id = i.id)::int as solution_count,
           (select count(*) from app.issue_sources l where l.issue_id = i.id)::int as source_count,
           (select count(*) from app.evidence_links l where l.issue_id = i.id)::int as evidence_count,
           (select count(*) from app.pilot_issues l where l.issue_id = i.id)::int as pilot_count
      from app.issues i
      join app.communities c on c.id = i.lead_community_id
      join app.records r on r.id = i.id
      left join app.vocab_terms rt on rt.vocab = 'readiness' and rt.code = i.readiness
     where not r.archived and i.workspace = app.current_ws() and i.active ${where.length ? "and " + where.join(" and ") : ""}
     order by ${order}`;
  return (await db.query(sql, p)).rows;
}

export async function subIssuesFor(db: Db, issueIds: string[]) {
  if (!issueIds.length) return [];
  return (await db.query(`select s.*, i.code as parent_code from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
    where s.parent_issue_id = any($1::uuid[]) and s.taxonomy_version = app.active_taxonomy() and s.active order by s.code`, [issueIds])).rows;
}

export async function getIssue(db: Db, code: string) {
  const r = await db.query(`select i.*, c.name as community, c.code as community_code, rec.review_status, rec.publication_state
    from app.issues i join app.communities c on c.id = i.lead_community_id join app.records rec on rec.id = i.id where i.code = $1`, [code]);
  return r.rows[0] ?? null;
}

export async function issueDetail(db: Db, issueId: string) {
  const q = async (sql: string) => (await db.query(sql, [issueId])).rows;
  const [subIssues, sources, solutions, pilots, precedents, roles, actions, evidence, links, assessments, challenges, contributing, requirements] = await Promise.all([
    q(`select s.*, (select json_agg(json_build_object('code', a.code, 'title', a.title)) from app.sub_issue_lineage l join app.sub_issues a on a.id = l.active_sub_issue_id where l.legacy_sub_issue_id = s.id) as successors
         from app.sub_issues s where s.parent_issue_id = $1 and s.taxonomy_version <> app.active_taxonomy() order by s.code`),
    q(`select l.id as link_id, l.locator, l.context, s.* from app.issue_sources l join app.sources s on s.id = l.source_id where l.issue_id = $1 order by s.code`),
    q(`select l.id as link_id, l.coverage, l.mechanism, l.limitations as link_limitations, s.code, s.title, s.provider_text, s.maturity, s.evidence_quality,
              s.regulatory_status, s.environmental_effect, s.gap_next_step, s.is_research_lead
         from app.solution_issue_links l join app.solutions s on s.id = l.solution_id where l.issue_id = $1 order by s.code`),
    q(`select l.id as link_id, p.* from app.pilot_issues l join app.pilots p on p.id = l.pilot_id where l.issue_id = $1 order by p.code`),
    q(`select l.id as link_id, l.rationale, p.* from app.precedent_issue_links l join app.regulatory_precedents p on p.id = l.precedent_id where l.issue_id = $1 order by p.jurisdiction`),
    q(`select a.*, coalesce((select json_agg(json_build_object('code', o.code, 'name', o.name, 'basis', m.match_basis)) from app.stakeholder_assignment_organisations m
              join app.organisations o on o.id = m.organisation_id where m.assignment_id = a.id), '[]') as orgs
         from app.stakeholder_assignments a where a.issue_id = $1
         order by (select sort_order from app.vocab_terms t where t.vocab='stakeholder_role' and t.code=a.role), a.candidate_text`),
    q(`select * from app.investigation_actions where issue_id = $1 order by status, priority, code`),
    q(`select l.id as link_id, l.stance, l.note, e.* from app.evidence_links l join app.evidence_items e on e.id = l.evidence_id where l.issue_id = $1 order by e.code`),
    q(`select l.id as link_id, l.relationship, l.rationale, case when l.from_issue_id = $1 then t.code else f.code end as other_code,
              case when l.from_issue_id = $1 then t.title else f.title end as other_title
         from app.issue_links l join app.issues f on f.id = l.from_issue_id join app.issues t on t.id = l.to_issue_id
        where l.from_issue_id = $1 or l.to_issue_id = $1 order by other_code`),
    q(`select a.*, u.display_name as assessor from app.assessments a join app.records r on r.id = a.id left join app.users u on u.id = a.assessor_id
        where a.issue_id = $1 order by a.effective_date desc, r.created_at desc`),
    q(`select c.*, r.review_status from app.challenges c join app.records r on r.id = c.id where c.issue_id = $1 order by c.code desc`),
    q(`select l.id as link_id, c.name, c.code from app.issue_communities l join app.communities c on c.id = l.community_id where l.issue_id = $1`),
    q(`select l.id as link_id, l.coverage_status, l.rationale, q.* from app.requirement_issue_links l join app.regulatory_requirements q on q.id = l.requirement_id where l.issue_id = $1 order by q.code`),
  ]);
  return { subIssues, sources, solutions, pilots, precedents, roles, actions, evidence, links, assessments, challenges, contributing, requirements };
}

// ------------------------------------------------------------------ record meta
export async function recordMeta(db: Db, id: string) {
  const r = await db.query(`select r.*, o.display_name as owner_name, app.access_level(r.id) as my_level,
      (select count(*) from app.revisions v where v.record_id = r.id)::int as revision_count
    from app.records r left join app.users o on o.id = r.owner_user_id where r.id = $1`, [id]);
  return r.rows[0] ?? null;
}

// ------------------------------------------------------------------ solutions
export async function listSolutions(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.issue) add("exists (select 1 from app.solution_issue_links l join app.issues i on i.id = l.issue_id where l.solution_id = s.id and i.code = any(?::text[]))", arr(f.issue));
  if (f.type) add("s.solution_type = any(?::text[])", arr(f.type));
  if (f.maturity) add("s.maturity = any(?::text[])", arr(f.maturity));
  if (f.evidence) add("s.evidence_quality && ?::text[]", arr(f.evidence));
  if (f.regulatory) add("s.regulatory_status = any(?::text[])", arr(f.regulatory));
  if (f.environmental) add("s.environmental_effect = any(?::text[])", arr(f.environmental));
  if (f.product) add("s.products && ?::text[]", arr(f.product));
  if (f.codes) add("s.code = any(?::text[])", arr(f.codes));
  if (f.provider) add("s.provider_text ilike ?", `%${f.provider}%`);
  if (f.q) add("s.fts @@ websearch_to_tsquery('english', ?)", f.q);
  const sql = `select s.*, r.review_status,
      (select coalesce(json_agg(i.code order by i.code), '[]') from app.solution_issue_links l join app.issues i on i.id = l.issue_id where l.solution_id = s.id) as issue_codes,
      (select coalesce(json_agg(src.code order by src.code), '[]') from app.solution_sources l join app.sources src on src.id = l.source_id where l.solution_id = s.id) as source_codes
    from app.solutions s join app.records r on r.id = s.id where not r.archived and s.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""} order by s.code`;
  return (await db.query(sql, p)).rows;
}

export async function getSolution(db: Db, code: string) {
  const s = (await db.query(`select s.*, r.review_status from app.solutions s join app.records r on r.id = s.id where s.code = $1`, [code])).rows[0];
  if (!s) return null;
  const q = async (sql: string) => (await db.query(sql, [s.id])).rows;
  const [issues, subIssues, sources, orgs, pilots, evidence, decisions, challenges] = await Promise.all([
    q(`select l.id as link_id, l.coverage, l.mechanism, l.assumptions, l.limitations, i.code, i.title, i.readiness from app.solution_issue_links l join app.issues i on i.id = l.issue_id where l.solution_id = $1 order by i.code`),
    q(`select l.id as link_id, l.coverage, l.mechanism, si.code, si.title from app.solution_issue_links l join app.sub_issues si on si.id = l.sub_issue_id where l.solution_id = $1 order by si.code`),
    q(`select l.id as link_id, l.locator, src.* from app.solution_sources l join app.sources src on src.id = l.source_id where l.solution_id = $1 order by src.code`),
    q(`select l.id as link_id, l.role, l.match_basis, o.code, o.name from app.solution_organisations l join app.organisations o on o.id = l.organisation_id where l.solution_id = $1`),
    q(`select l.id as link_id, p.* from app.pilot_solutions l join app.pilots p on p.id = l.pilot_id where l.solution_id = $1`),
    q(`select l.id as link_id, l.stance, e.code, e.claim, e.evidence_quality from app.evidence_links l join app.evidence_items e on e.id = l.evidence_id where l.solution_id = $1`),
    q(`select * from app.regulatory_decisions where solution_id = $1 order by decision_date`),
    q(`select * from app.challenges where solution_id = $1 order by code desc`),
  ]);
  return { ...s, issues, subIssues, sources, orgs, pilots, evidence, decisions, challenges };
}

export async function coverageMatrix(db: Db, communityCode?: string, issueCode?: string) {
  const issues = (await db.query(`select i.id, i.code, i.title, c.code as community_code from app.issues i join app.communities c on c.id = i.lead_community_id
     where i.workspace = app.current_ws() and i.active and ($1::text is null or c.code = $1) and ($2::text is null or i.code = $2) order by i.code`, [communityCode ?? null, issueCode ?? null])).rows;
  const solutions = (await db.query(`select id, code, title from app.solutions where workspace = app.current_ws() order by code`)).rows;
  const links = (await db.query(`select l.solution_id, l.issue_id, l.coverage from app.solution_issue_links l where l.issue_id is not null`)).rows;
  return { issues, solutions, links };
}

// ------------------------------------------------------------------ organisations
export async function listOrganisations(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.community) add("exists (select 1 from app.organisation_communities oc join app.communities c on c.id = oc.community_id where oc.organisation_id = o.id and c.code = any(?::text[]))", arr(f.community));
  if (f.kind) add("o.entity_kind = any(?::text[])", arr(f.kind));
  if (f.category) add("o.category ilike ?", `%${f.category}%`);
  if (f.issue) add("exists (select 1 from app.organisation_issues oi join app.issues i on i.id = oi.issue_id where oi.organisation_id = o.id and i.code = any(?::text[]))", arr(f.issue));
  if (f.q) add("o.fts @@ websearch_to_tsquery('english', ?)", f.q);
  return (await db.query(`select o.*, r.contains_personal_data,
      (select coalesce(json_agg(c.short_name order by c.name), '[]') from app.organisation_communities oc join app.communities c on c.id = oc.community_id where oc.organisation_id = o.id) as communities,
      (select count(*) from app.organisation_issues oi where oi.organisation_id = o.id)::int as issue_count,
      (select count(*) from app.stakeholder_assignment_organisations m where m.organisation_id = o.id)::int as role_count
    from app.organisations o join app.records r on r.id = o.id where not r.archived and o.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""} order by o.name`, p)).rows;
}

// ------------------------------------------------------------------ sources and evidence
export async function listSources(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.q) add("(s.fts @@ websearch_to_tsquery('english', ?) or s.code ilike trim(?))", f.q);
  if (f.type) add("s.source_type ilike ?", `%${f.type}%`);
  if (f.review) add("s.review_state = any(?::text[])", arr(f.review));
  if (f.public) add("s.is_public_source = ?", f.public === "yes");
  if (f.issue) add("exists (select 1 from app.issue_sources l join app.issues i on i.id = l.issue_id where l.source_id = s.id and i.code = any(?::text[]))", arr(f.issue));
  if (f.year) add("extract(year from s.publication_date) = ?", Number(f.year));
  return (await db.query(`select s.*,
      (select coalesce(json_agg(i.code order by i.code), '[]') from app.issue_sources l join app.issues i on i.id = l.issue_id where l.source_id = s.id) as issue_codes,
      (select count(*) from app.solution_sources l where l.source_id = s.id)::int as solution_count,
      (select count(*) from app.evidence_sources l where l.source_id = s.id)::int as evidence_count
    from app.sources s join app.records r on r.id = s.id where not r.archived and s.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""}
    order by case when s.code ~ '^R[0-9]+$' then 0 else 1 end, length(s.code), s.code`, p)).rows;
}

export async function listEvidence(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.q) add("e.fts @@ websearch_to_tsquery('english', ?)", f.q);
  if (f.issue) add("exists (select 1 from app.evidence_links l join app.issues i on i.id = l.issue_id where l.evidence_id = e.id and i.code = any(?::text[]))", arr(f.issue));
  if (f.evidence) add("e.evidence_quality && ?::text[]", arr(f.evidence));
  return (await db.query(`select e.*, r.review_status, r.access_level,
      (select coalesce(json_agg(i.code order by i.code), '[]') from app.evidence_links l join app.issues i on i.id = l.issue_id where l.evidence_id = e.id) as issue_codes,
      (select coalesce(json_agg(s.code order by s.code), '[]') from app.evidence_sources l join app.sources s on s.id = l.source_id where l.evidence_id = e.id) as source_codes
    from app.evidence_items e join app.records r on r.id = e.id where not r.archived and e.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""} order by e.code`, p)).rows;
}

// ------------------------------------------------------------------ regulation
export async function listPrecedents(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.jurisdiction) add("p.jurisdiction = any(?::text[])", arr(f.jurisdiction));
  if (f.kind) add("p.record_kind = any(?::text[])", arr(f.kind));
  if (f.status) add("p.instrument_status = any(?::text[])", arr(f.status));
  if (f.issue) add("exists (select 1 from app.precedent_issue_links l join app.issues i on i.id = l.issue_id where l.precedent_id = p.id and i.code = any(?::text[]))", arr(f.issue));
  if (f.q) add("p.fts @@ websearch_to_tsquery('english', ?)", f.q);
  return (await db.query(`select p.*,
      (select coalesce(json_agg(i.code order by i.code), '[]') from app.precedent_issue_links l join app.issues i on i.id = l.issue_id where l.precedent_id = p.id) as issue_codes
    from app.regulatory_precedents p join app.records r on r.id = p.id where not r.archived and p.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""} order by p.record_kind desc, p.jurisdiction`, p)).rows;
}

export async function listRequirements(db: Db) {
  return (await db.query(`select q.*, s.code as source_code,
      (select coalesce(json_agg(json_build_object('link_id', l.id, 'code', coalesce(i.code, si.code), 'status', l.coverage_status, 'rationale', l.rationale) order by coalesce(i.code, si.code)), '[]')
         from app.requirement_issue_links l left join app.issues i on i.id = l.issue_id left join app.sub_issues si on si.id = l.sub_issue_id where l.requirement_id = q.id) as links
    from app.regulatory_requirements q left join app.sources s on s.id = q.source_id order by q.code`)).rows;
}

// ------------------------------------------------------------------ pilots and actions
export async function listPilots(db: Db, f: Filters) {
  const p: unknown[] = [];
  let where = "";
  if (f.codes) { p.push(arr(f.codes)); where = `and pl.code = any($1::text[])`; }
  return (await db.query(`select pl.*, r.review_status,
      (select coalesce(json_agg(s.code order by s.code), '[]') from app.pilot_solutions l join app.solutions s on s.id = l.solution_id where l.pilot_id = pl.id) as solution_codes,
      (select coalesce(json_agg(i.code order by i.code), '[]') from app.pilot_issues l join app.issues i on i.id = l.issue_id where l.pilot_id = pl.id) as issue_codes,
      (select count(*) from app.regulatory_decisions d where d.pilot_id = pl.id and d.decision_kind = 'written_decision')::int as decision_count
    from app.pilots pl join app.records r on r.id = pl.id where not r.archived and pl.workspace = app.current_ws() ${where} order by pl.code`, p)).rows;
}

export async function listActions(db: Db, f: Filters) {
  const where: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.status) add("a.status = any(?::text[])", arr(f.status));
  if (f.issue) add("i.code = any(?::text[])", arr(f.issue));
  if (f.community) add("c.code = any(?::text[])", arr(f.community));
  return (await db.query(`select a.*, i.code as issue_code, i.title as issue_title, c.name as community, u.display_name as assignee
    from app.investigation_actions a left join app.issues i on i.id = a.issue_id left join app.communities c on c.id = a.assigned_community_id
    left join app.users u on u.id = a.assigned_user_id
    where a.workspace = app.current_ws() ${where.length ? "and " + where.join(" and ") : ""}
    order by case a.status when 'open' then 0 when 'in_progress' then 1 else 2 end, case a.priority when 'high' then 0 when 'medium' then 1 else 2 end, a.due_date nulls last, a.code`, p)).rows;
}

// ------------------------------------------------------------------ dashboard
export async function dashboard(db: Db) {
  const one = async (sql: string) => (await db.query(sql)).rows;
  const [totals, byCommunity, subReadiness, priorities, actions, recent, pilots] = await Promise.all([
    one(`select (select count(*) from app.issues where workspace = app.current_ws() and active)::int as issues,
                (select count(*) from app.sub_issues where taxonomy_version = app.active_taxonomy() and workspace = app.current_ws() and active)::int as sub_issues,
                (select count(*) from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.workspace = app.current_ws() and i.active)::int as roles,
                (select count(*) from app.solutions where workspace = app.current_ws())::int as solutions,
                (select count(*) from app.sources where workspace = app.current_ws())::int as sources, (select count(*) from app.organisations where workspace = app.current_ws())::int as organisations,
                (select count(*) from app.pilots where workspace = app.current_ws())::int as pilots, (select count(*) from app.evidence_items where workspace = app.current_ws())::int as evidence,
                (select count(*) from app.regulatory_decisions where decision_kind = 'written_decision')::int as decisions,
                (select max(updated_at) from app.records) as as_of`),
    one(`select c.code, c.name, i.readiness, count(i.id)::int as n from app.communities c left join app.issues i on i.lead_community_id = c.id and i.workspace = app.current_ws() and i.active group by 1,2,3 order by 2`),
    one(`select readiness, count(*)::int as n from app.sub_issues where taxonomy_version = 'v02' and workspace = app.current_ws() group by 1`),
    one(`select i.code, i.title, i.readiness, i.impact, i.effort, i.investigation_priority from app.issues i
          where i.workspace = app.current_ws() and i.active and i.readiness in ('open','candidate_solutions') order by case i.readiness when 'open' then 0 else 1 end, i.impact desc nulls last, i.effort, i.code limit 8`),
    one(`select a.code, a.question, a.status, a.priority, a.due_date, i.code as issue_code from app.investigation_actions a left join app.issues i on i.id = a.issue_id
          where a.workspace = app.current_ws() and a.status in ('open','in_progress') order by a.due_date nulls last, case a.priority when 'high' then 0 when 'medium' then 1 else 2 end limit 6`),
    one(`select v.at, v.table_name, u.display_name, coalesce(v.new_row->>'code', v.new_row->>'title') as label from app.revisions v left join app.users u on u.id = v.actor_id
          where v.actor_id <> '00000000-0000-0000-0000-000000000001' order by v.at desc limit 6`),
    one(`select code, title, maturity, regulatory_status, results_status from app.pilots where workspace = app.current_ws() order by code`),
  ]);
  return { totals: totals[0], byCommunity, subReadiness, priorities, actions, recent, pilots };
}

// ------------------------------------------------------------------ search
export async function search(db: Db, q: string) {
  if (!q.trim()) return [];
  const run = (sql: string) => db.query(sql, [q, q.trim()]).then((r) => r.rows);
  const parts = await Promise.all([
    run(`select 'issue' as kind, code, title, '/issues/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.issues where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = $2)`),
    run(`select case when taxonomy_version = app.active_taxonomy() and active then 'question' when taxonomy_version = app.active_taxonomy() then 'question moved to another workspace' else 'historical question (v02)' end as kind, code, title as title,
      case when taxonomy_version = app.active_taxonomy() then '/questions/' else '/sub-issues/' end || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank
      from app.sub_issues where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = $2)`),
    run(`select 'solution' as kind, code, title as title, '/solutions/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.solutions where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = upper($2))`),
    run(`select 'source' as kind, code, title as title, '/evidence/sources/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.sources where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = upper($2))`),
    run(`select 'evidence' as kind, code, left(claim, 160) as title, '/evidence/items/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.evidence_items where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = upper($2))`),
    run(`select 'organisation' as kind, code, name as title, '/organisations/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.organisations where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or name ilike '%' || $2 || '%')`),
    run(`select 'regulation' as kind, code, jurisdiction || coalesce(' – ' || instrument, '') as title, '/regulations/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.regulatory_precedents where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or jurisdiction ilike $2)`),
    run(`select 'pilot' as kind, code, title as title, '/pilots/' || code as href, ts_rank(fts, websearch_to_tsquery('english',$1)) as rank from app.pilots where workspace = app.current_ws() and (fts @@ websearch_to_tsquery('english',$1) or code = upper($2))`),
  ]);
  return parts.flat().map((r) => ({ kind: r.kind, code: r.code, title: r.title, href: r.href, rank: Number(r.rank ?? 0) })).sort((a, b) => b.rank - a.rank).slice(0, 100);
}

// ------------------------------------------------------------------ select options
export async function options(db: Db, kind: string): Promise<{ id: string; label: string }[]> {
  const sql: Record<string, string> = {
    issue: "select id, code || ' – ' || title as label from app.issues where workspace = app.current_ws() and active order by code",
    sub_issue: "select id, code || ' – ' || title as label from app.sub_issues where taxonomy_version = app.active_taxonomy() and workspace = app.current_ws() and active order by code",
    source: "select id, code || ' – ' || left(title, 90) as label from app.sources where workspace = app.current_ws() order by length(code), code",
    solution: "select id, code || ' – ' || title as label from app.solutions where workspace = app.current_ws() order by code",
    community: "select id, name as label from app.communities order by name",
    organisation: "select id, code || ' – ' || name as label from app.organisations where workspace = app.current_ws() order by name",
    pilot: "select id, code || ' – ' || title as label from app.pilots where workspace = app.current_ws() order by code",
    precedent: "select id, code || ' – ' || jurisdiction as label from app.regulatory_precedents where workspace = app.current_ws() order by code",
    evidence: "select id, code || ' – ' || left(claim, 80) as label from app.evidence_items where workspace = app.current_ws() order by code",
    instrument: "select id, code || ' – ' || left(title, 90) as label from app.legal_instruments where workspace = app.current_ws() order by code",
    case: "select id, code || ' – ' || left(title, 90) as label from app.commission_cases where workspace = app.current_ws() order by code",
  };
  if (!sql[kind]) return [];
  return (await db.query(sql[kind])).rows;
}
