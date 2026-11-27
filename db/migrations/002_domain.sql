-- 002 Domain model. Every table's primary key `id` is also its record envelope (app.records.id).
-- Narrative fields are plain text / Markdown, rendered sanitised by the application.

-- ================================================================ taxonomy
create table app.communities (
  id uuid primary key references app.records(id),
  code text not null unique,                -- CSC, MV, OE, RI
  name text not null unique,
  short_name text,
  description text,
  coordinators text
);

create table app.issues (
  id uuid primary key references app.records(id),
  code text not null unique check (code ~ '^[0-9]{2,}$'),
  title text not null,
  definition text,
  why_it_matters text,
  lead_community_id uuid not null references app.communities(id),
  impact smallint check (impact between 1 and 4),
  effort smallint check (effort between 1 and 4),
  readiness text not null default 'not_assessed' check (app.vocab_ok('readiness', readiness)),
  readiness_approval text not null default 'provisional' check (readiness_approval in ('provisional','approved')),
  evidence_state text,                      -- workbook free-text label, preserved verbatim
  evidence_narrative text,                  -- "Evidence and candidate approaches"
  unproven text,                            -- "What remains unproven"
  next_test text,
  assessment_scope text,
  products text[] not null default '{}' check (app.vocab_all_ok('product', products)),
  jurisdictions text[] not null default '{}',
  assessment_status text check (app.vocab_ok('assessment_status', assessment_status)),
  investigation_priority text,
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(title,'') || ' ' || coalesce(definition,'') || ' ' ||
      coalesce(evidence_narrative,'') || ' ' || coalesce(unproven,'') || ' ' || coalesce(next_test,'') || ' ' ||
      coalesce(investigation_priority,''))) stored
);
create index issues_fts on app.issues using gin(fts);
create index issues_community_idx on app.issues(lead_community_id);

-- contributing communities (lead community is on the issue itself)
create table app.issue_communities (
  id uuid primary key references app.records(id),
  issue_id uuid not null references app.issues(id),
  community_id uuid not null references app.communities(id),
  role text not null default 'contributing' check (role in ('contributing')),
  unique (issue_id, community_id)
);

create table app.sub_issues (
  id uuid primary key references app.records(id),
  code text not null unique check (code ~ '^[0-9]{2,}\.[0-9]{2,}$'),
  parent_issue_id uuid not null references app.issues(id),
  lead_community_id uuid references app.communities(id),
  title text not null,
  success_criterion text,
  readiness text not null default 'not_assessed' check (app.vocab_ok('readiness', readiness)),
  maturity text not null default 'not_assessed' check (app.vocab_ok('maturity', maturity)),
  evidence_quality text[] not null default '{}' check (app.vocab_all_ok('evidence_quality', evidence_quality)),
  regulatory_status text not null default 'not_assessed' check (app.vocab_ok('regulatory_status', regulatory_status)),
  potential_contributors text,             -- free text, not resolved to organisations
  assessment_basis text,
  assessment_status text check (app.vocab_ok('assessment_status', assessment_status)),
  proposed_next_action text,
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(title,'') || ' ' || coalesce(success_criterion,'') || ' ' ||
      coalesce(assessment_basis,'') || ' ' || coalesce(potential_contributors,''))) stored
);
create index sub_issues_fts on app.sub_issues using gin(fts);
create index sub_issues_parent_idx on app.sub_issues(parent_issue_id);

create table app.issue_links (
  id uuid primary key references app.records(id),
  from_issue_id uuid not null references app.issues(id),
  to_issue_id uuid not null references app.issues(id),
  relationship text not null check (relationship in ('dependency','overlap','interface')),
  rationale text,
  check (from_issue_id <> to_issue_id),
  unique (from_issue_id, to_issue_id, relationship)
);

-- ================================================================ organisations and stakeholders
create table app.organisations (
  id uuid primary key references app.records(id),
  code text not null unique,
  name text not null,
  entity_kind text not null default 'unreviewed' check (entity_kind in ('organisation','group','cohort','unreviewed')),
  category text,
  geography text,
  website text,
  engagement_status text,
  potential_contribution text,
  communities_raw text,
  issue_ids_raw text,
  public_attribution_permission boolean not null default false,
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(name,'') || ' ' || coalesce(category,'') || ' ' || coalesce(potential_contribution,''))) stored
);
create index organisations_fts on app.organisations using gin(fts);

create table app.organisation_aliases (
  id uuid primary key references app.records(id),
  organisation_id uuid not null references app.organisations(id),
  alias text not null,
  approved_by text,
  unique (alias)
);

create table app.organisation_communities (
  id uuid primary key references app.records(id),
  organisation_id uuid not null references app.organisations(id),
  community_id uuid not null references app.communities(id),
  unique (organisation_id, community_id)
);

create table app.organisation_issues (
  id uuid primary key references app.records(id),
  organisation_id uuid not null references app.organisations(id),
  issue_id uuid not null references app.issues(id),
  unique (organisation_id, issue_id)
);

create table app.stakeholder_assignments (
  id uuid primary key references app.records(id),
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  role text not null check (app.vocab_ok('stakeholder_role', role)),
  candidate_text text not null,            -- original string, preserved verbatim
  engagement_status text,
  contribution text,
  source_note text,
  check ((issue_id is null) <> (sub_issue_id is null))
);
create index sa_issue_idx on app.stakeholder_assignments(issue_id);

-- only unambiguous exact matches or curator-approved aliases
create table app.stakeholder_assignment_organisations (
  id uuid primary key references app.records(id),
  assignment_id uuid not null references app.stakeholder_assignments(id),
  organisation_id uuid not null references app.organisations(id),
  match_basis text not null check (match_basis in ('exact_name','approved_alias','curator')),
  matched_text text not null,
  unique (assignment_id, organisation_id)
);

-- ================================================================ sources and evidence
create table app.sources (
  id uuid primary key references app.records(id),
  code text not null unique,
  title text not null,
  authors_publisher text,
  source_type text,                        -- workbook "Evidence type", verbatim
  edition_text text,                       -- verbatim "Publication date / edition"
  publication_date date,
  publication_date_precision text not null default 'unknown' check (publication_date_precision in ('day','month','year','unknown')),
  uri text,
  reference_note text,                     -- non-URL references (e.g. internal attachment notes)
  document_identifier text,
  is_public_source boolean not null default false,
  redistribution_rights text not null default 'not_assessed' check (redistribution_rights in ('not_assessed','link_only','permitted','not_permitted')),
  limitations text,
  review_state text not null default 'to_confirm' check (app.vocab_ok('source_review', review_state)),
  link_status text not null default 'unchecked' check (link_status in ('unchecked','ok','broken','stale')),
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(title,'') || ' ' || coalesce(source_type,'') || ' ' ||
      coalesce(authors_publisher,'') || ' ' || coalesce(limitations,'') || ' ' || coalesce(edition_text,''))) stored
);
create index sources_fts on app.sources using gin(fts);

create table app.issue_sources (
  id uuid primary key references app.records(id),
  issue_id uuid not null references app.issues(id),
  source_id uuid not null references app.sources(id),
  locator text,
  context text,
  unique (issue_id, source_id)
);
create table app.sub_issue_sources (
  id uuid primary key references app.records(id),
  sub_issue_id uuid not null references app.sub_issues(id),
  source_id uuid not null references app.sources(id),
  locator text,
  context text,
  unique (sub_issue_id, source_id)
);

create table app.solutions (
  id uuid primary key references app.records(id),
  code text not null unique,
  title text not null,
  provider_text text,                      -- workbook "Organisation / jurisdiction", verbatim
  description text,
  solution_type text check (app.vocab_ok('solution_type', solution_type)),
  is_research_lead boolean not null default false,
  applicability text,
  products text[] not null default '{}' check (app.vocab_all_ok('product', products)),
  geography text,
  maturity text not null default 'not_assessed' check (app.vocab_ok('maturity', maturity)),
  evidence_quality text[] not null default '{}' check (app.vocab_all_ok('evidence_quality', evidence_quality)),
  regulatory_status text not null default 'not_assessed' check (app.vocab_ok('regulatory_status', regulatory_status)),
  environmental_effect text not null default 'unknown' check (app.vocab_ok('environmental_effect', environmental_effect)),
  environmental_notes text,
  cost_performance text,
  data_assurance_requirements text,
  limitations text,
  gap_next_step text,
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(title,'') || ' ' || coalesce(provider_text,'') || ' ' ||
      coalesce(description,'') || ' ' || coalesce(gap_next_step,'') || ' ' || coalesce(limitations,''))) stored
);
create index solutions_fts on app.solutions using gin(fts);

create table app.solution_sources (
  id uuid primary key references app.records(id),
  solution_id uuid not null references app.solutions(id),
  source_id uuid not null references app.sources(id),
  locator text,
  unique (solution_id, source_id)
);

create table app.solution_issue_links (
  id uuid primary key references app.records(id),
  solution_id uuid not null references app.solutions(id),
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  coverage text not null default 'not_assessed' check (app.vocab_ok('coverage', coverage)),
  mechanism text,
  assumptions text,
  limitations text,
  check ((issue_id is null) <> (sub_issue_id is null))
);
create unique index sil_issue_uq on app.solution_issue_links(solution_id, issue_id) where issue_id is not null;
create unique index sil_sub_uq on app.solution_issue_links(solution_id, sub_issue_id) where sub_issue_id is not null;
create index sil_issue_idx on app.solution_issue_links(issue_id);

create table app.solution_organisations (
  id uuid primary key references app.records(id),
  solution_id uuid not null references app.solutions(id),
  organisation_id uuid not null references app.organisations(id),
  role text not null default 'provider' check (role in ('provider','research_lead','owner','contributor')),
  match_basis text not null default 'curator',
  unique (solution_id, organisation_id, role)
);

create table app.evidence_items (
  id uuid primary key references app.records(id),
  code text not null unique,
  claim text not null,
  summary text,
  locator text,
  provenance text not null default 'reported' check (provenance in ('reported','observed','analytical')),
  evidence_quality text[] not null default '{}' check (app.vocab_all_ok('evidence_quality', evidence_quality)),
  scope text,
  products text[] not null default '{}' check (app.vocab_all_ok('product', products)),
  jurisdictions text[] not null default '{}',
  relevance text,
  limitations text,
  sample_uncertainty text,
  independent_status text not null default 'not_independent' check (independent_status in ('not_independent','independent','unknown')),
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(claim,'') || ' ' || coalesce(summary,'') || ' ' || coalesce(scope,'') || ' ' || coalesce(limitations,''))) stored
);
create index evidence_fts on app.evidence_items using gin(fts);

create table app.evidence_sources (
  id uuid primary key references app.records(id),
  evidence_id uuid not null references app.evidence_items(id),
  source_id uuid not null references app.sources(id),
  locator text,
  unique (evidence_id, source_id)
);

-- ================================================================ regulation
create table app.regulatory_precedents (
  id uuid primary key references app.records(id),
  code text not null unique,
  jurisdiction text not null,
  instrument text,
  provision text,
  record_kind text not null default 'research_lead' check (record_kind in ('research_lead','documented')),
  instrument_status text not null default 'not_verified' check (app.vocab_ok('instrument_status', instrument_status)),
  effective_date date,
  applicability_date date,
  dates_note text,
  mechanism text,
  implementation_results text,
  enforcement text,
  transferability text,
  limits text,
  provenance_note text,
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(jurisdiction,'') || ' ' || coalesce(instrument,'') || ' ' || coalesce(provision,'') || ' ' ||
      coalesce(mechanism,'') || ' ' || coalesce(transferability,''))) stored
);
create index precedents_fts on app.regulatory_precedents using gin(fts);

create table app.precedent_issue_links (
  id uuid primary key references app.records(id),
  precedent_id uuid not null references app.regulatory_precedents(id),
  issue_id uuid not null references app.issues(id),
  rationale text,
  unique (precedent_id, issue_id)
);
create table app.precedent_sources (
  id uuid primary key references app.records(id),
  precedent_id uuid not null references app.regulatory_precedents(id),
  source_id uuid not null references app.sources(id),
  locator text,
  unique (precedent_id, source_id)
);

create table app.regulatory_requirements (
  id uuid primary key references app.records(id),
  code text not null unique,
  instrument text not null,
  provision text not null,                 -- article / annex / paragraph
  description text,
  products text[] not null default '{}' check (app.vocab_all_ok('product', products)),
  affected_actor text,
  jurisdiction text not null default 'EU',
  applicability_date date,
  dates_note text,
  instrument_status text not null default 'not_verified' check (app.vocab_ok('instrument_status', instrument_status)),
  source_id uuid references app.sources(id),
  legal_review_status text not null default 'unreviewed' check (legal_review_status in ('unreviewed','in_review','reviewed')),
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(instrument,'') || ' ' || coalesce(provision,'') || ' ' || coalesce(description,''))) stored
);

create table app.requirement_issue_links (
  id uuid primary key references app.records(id),
  requirement_id uuid not null references app.regulatory_requirements(id),
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  coverage_status text not null default 'unreviewed' check (coverage_status in ('unreviewed','mapped','gap_identified','not_applicable')),
  rationale text,
  check ((issue_id is null) <> (sub_issue_id is null)),
  check (coverage_status <> 'not_applicable' or coalesce(rationale,'') <> '')
);

-- ================================================================ pilots and decisions
create table app.pilots (
  id uuid primary key references app.records(id),
  code text not null unique,
  title text not null,
  objective text,
  products text[] not null default '{}' check (app.vocab_all_ok('product', products)),
  chain_configuration text,
  geography text,
  scope text,
  period_text text,
  design text,
  data_completeness text,
  success_criteria text,
  results text,
  results_status text not null default 'not_reported' check (results_status in ('not_reported','reported_by_participant','independently_verified')),
  uncertainties text,
  assurance text,
  authority_involvement text,
  acceptance_scope text,
  replication_limits text,
  maturity text not null default 'not_assessed' check (app.vocab_ok('maturity', maturity)),
  evidence_quality text[] not null default '{}' check (app.vocab_all_ok('evidence_quality', evidence_quality)),
  regulatory_status text not null default 'not_assessed' check (app.vocab_ok('regulatory_status', regulatory_status)),
  environmental_effect text not null default 'unknown' check (app.vocab_ok('environmental_effect', environmental_effect)),
  publication_permission text not null default 'not_granted' check (publication_permission in ('not_granted','granted')),
  fts tsvector generated always as (to_tsvector('english',
      coalesce(code,'') || ' ' || coalesce(title,'') || ' ' || coalesce(objective,'') || ' ' || coalesce(design,'') || ' ' || coalesce(results,''))) stored
);

create table app.pilot_solutions (
  id uuid primary key references app.records(id),
  pilot_id uuid not null references app.pilots(id),
  solution_id uuid not null references app.solutions(id),
  unique (pilot_id, solution_id)
);
create table app.pilot_issues (
  id uuid primary key references app.records(id),
  pilot_id uuid not null references app.pilots(id),
  issue_id uuid not null references app.issues(id),
  unique (pilot_id, issue_id)
);

create table app.regulatory_decisions (
  id uuid primary key references app.records(id),
  code text not null unique,
  pilot_id uuid references app.pilots(id),
  solution_id uuid references app.solutions(id),
  decision_kind text not null default 'stakeholder_expectation' check (decision_kind in ('written_decision','stakeholder_expectation')),
  authority text,
  jurisdiction text,
  decision_date date,
  scope_conditions text,
  document_source_id uuid references app.sources(id),
  validity text,
  recognition_status text not null default 'not_assessed' check (app.vocab_ok('regulatory_status', recognition_status)),
  check (pilot_id is not null or solution_id is not null),
  -- an "accepted" status requires a written decision with authority and date
  check (recognition_status not in ('accepted_defined_scope','broader_recognition')
         or (decision_kind = 'written_decision' and authority is not null and decision_date is not null and document_source_id is not null))
);

-- ================================================================ evidence links (one target per row)
create table app.evidence_links (
  id uuid primary key references app.records(id),
  evidence_id uuid not null references app.evidence_items(id),
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  solution_id uuid references app.solutions(id),
  pilot_id uuid references app.pilots(id),
  precedent_id uuid references app.regulatory_precedents(id),
  stance text not null default 'context' check (stance in ('supports','contradicts','context')),
  note text,
  check (num_nonnulls(issue_id, sub_issue_id, solution_id, pilot_id, precedent_id) = 1)
);
create unique index evidence_links_uq on app.evidence_links(evidence_id,
  coalesce(issue_id, sub_issue_id, solution_id, pilot_id, precedent_id));

-- ================================================================ assessments, actions, challenges
create table app.assessments (
  id uuid primary key references app.records(id),
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  solution_id uuid references app.solutions(id),
  pilot_id uuid references app.pilots(id),
  dimension text not null check (dimension in ('readiness','maturity','regulatory_status','evidence_quality','environmental_effect')),
  value text not null,
  previous_value text,
  scope text,
  rationale text,
  assessor_id uuid references app.users(id),
  approval_state text not null default 'provisional' check (approval_state in ('provisional','approved')),
  effective_date date not null default current_date,
  check (num_nonnulls(issue_id, sub_issue_id, solution_id, pilot_id) = 1)
);

create table app.investigation_actions (
  id uuid primary key references app.records(id),
  code text not null unique,
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  question text not null,
  proposed_test text,
  assigned_user_id uuid references app.users(id),
  assigned_community_id uuid references app.communities(id),
  evidence_holder text,
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  status text not null default 'open' check (status in ('open','in_progress','done','dropped')),
  due_date date,
  outcome text,
  check (num_nonnulls(issue_id, sub_issue_id) <= 1)
);

create table app.challenges (
  id uuid primary key references app.records(id),
  code text not null unique,
  issue_id uuid references app.issues(id),
  sub_issue_id uuid references app.sub_issues(id),
  solution_id uuid references app.solutions(id),
  pilot_id uuid references app.pilots(id),
  target_field text,
  statement text not null,
  evidence text,
  proposed_correction text,
  conflict_declaration text,
  response text,
  disposition text not null default 'open' check (disposition in ('open','accepted','rejected','disagreement_documented','withdrawn')),
  check (num_nonnulls(issue_id, sub_issue_id, solution_id, pilot_id) = 1)
);

-- ================================================================ Phase B tables (schema ready, UI minimal)
create table app.contributions (
  id uuid primary key references app.records(id),
  code text not null unique,
  contribution_type text not null check (contribution_type in ('source','solution','pilot','obstacle','correction','regulatory_precedent','taxonomy_proposal')),
  title text not null,
  narrative text,
  proposed_issue_ids uuid[] not null default '{}',
  help_classify boolean not null default false,
  source_reference text,
  scope text,
  limitations text,
  conflict_disclosure text,
  rights_assertion text,
  requested_sharing text not null default 'restricted' check (requested_sharing in ('restricted','community','public')),
  requested_attribution text not null default 'none' check (requested_attribution in ('none','organisation','named')),
  workflow_state text not null default 'draft' check (app.vocab_ok('review_status', workflow_state))
);

create table app.stakeholder_intelligence (
  id uuid primary key references app.records(id),
  observed_on date,
  observation text not null,
  attribution_restrictions text not null,
  issue_ids uuid[] not null default '{}',
  confidence text,
  follow_up text
);

create table app.documents (
  id uuid primary key references app.records(id),
  storage_key text not null unique,
  file_name text not null,
  sha256 text not null,
  mime_type text not null,
  size_bytes bigint not null,
  rights text,
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','quarantined'))
);

-- ================================================================ reports and publication
create table app.report_snapshots (
  id uuid primary key references app.records(id),
  code text not null unique,
  template text not null,
  title text not null,
  audience text not null,
  parameters jsonb not null default '{}',
  content jsonb not null,
  included_record_ids uuid[] not null default '{}'
);

create table app.publication_requests (
  id uuid primary key references app.records(id),
  code text not null unique,
  kind text not null check (kind in ('taxonomy')),
  title text not null,
  summary text,
  payload jsonb not null,                 -- sanitised, allow-listed fields only
  source_record_ids uuid[] not null,
  redaction_notes text,
  status text not null default 'proposed' check (status in ('proposed','approved','published','rejected','withdrawn')),
  release_id uuid
);

create table app.publication_approvals (
  id uuid primary key references app.records(id),
  request_id uuid not null references app.publication_requests(id),
  approver_id uuid not null references app.users(id),
  statement text not null,
  unique (request_id, approver_id)
);

-- ================================================================ triggers + RLS, uniformly
create function app.secure_table(p_table text, p_endpoints text[] default '{}', p_optional text[] default '{}', p_deletable boolean default false)
returns void language plpgsql as $$
declare
  read_expr text := 'app.can_read(id)';
  ins_expr text := 'app.can_edit(id)';
  e text;
begin
  foreach e in array p_endpoints loop
    read_expr := read_expr || format(' and app.can_read(%I)', e);
    ins_expr := ins_expr || format(' and app.can_read(%I)', e);
  end loop;
  foreach e in array p_optional loop
    read_expr := read_expr || format(' and app.can_read_opt(%I)', e);
    ins_expr := ins_expr || format(' and app.can_read_opt(%I)', e);
  end loop;
  execute format('alter table app.%I enable row level security', p_table);
  execute format('create policy %I on app.%I for select using (%s)', p_table || '_select', p_table, read_expr);
  execute format('create policy %I on app.%I for insert with check (%s)', p_table || '_insert', p_table, ins_expr);
  execute format('create policy %I on app.%I for update using (%s) with check (%s)', p_table || '_update', p_table, read_expr || ' and app.can_edit(id)', ins_expr);
  execute format('create trigger %I after update on app.%I for each row execute function app.track_revision()', p_table || '_rev', p_table);
  if p_deletable then
    execute format('create policy %I on app.%I for delete using (app.can_edit(id))', p_table || '_delete', p_table);
    execute format('grant select, insert, update, delete on app.%I to :app_role', p_table);
  else
    execute format('grant select, insert, update on app.%I to :app_role', p_table);
  end if;
end $$;

select app.secure_table('communities');
select app.secure_table('issues', '{lead_community_id}');
select app.secure_table('issue_communities', '{issue_id,community_id}', '{}', true);
select app.secure_table('sub_issues', '{parent_issue_id}', '{lead_community_id}');
select app.secure_table('issue_links', '{from_issue_id,to_issue_id}', '{}', true);
select app.secure_table('organisations');
select app.secure_table('organisation_aliases', '{organisation_id}', '{}', true);
select app.secure_table('organisation_communities', '{organisation_id,community_id}', '{}', true);
select app.secure_table('organisation_issues', '{organisation_id,issue_id}', '{}', true);
select app.secure_table('stakeholder_assignments', '{}', '{issue_id,sub_issue_id}');
select app.secure_table('stakeholder_assignment_organisations', '{assignment_id,organisation_id}', '{}', true);
select app.secure_table('sources');
select app.secure_table('issue_sources', '{issue_id,source_id}', '{}', true);
select app.secure_table('sub_issue_sources', '{sub_issue_id,source_id}', '{}', true);
select app.secure_table('solutions');
select app.secure_table('solution_sources', '{solution_id,source_id}', '{}', true);
select app.secure_table('solution_issue_links', '{solution_id}', '{issue_id,sub_issue_id}', true);
select app.secure_table('solution_organisations', '{solution_id,organisation_id}', '{}', true);
select app.secure_table('evidence_items');
select app.secure_table('evidence_sources', '{evidence_id,source_id}', '{}', true);
select app.secure_table('regulatory_precedents');
select app.secure_table('precedent_issue_links', '{precedent_id,issue_id}', '{}', true);
select app.secure_table('precedent_sources', '{precedent_id,source_id}', '{}', true);
select app.secure_table('regulatory_requirements', '{}', '{source_id}');
select app.secure_table('requirement_issue_links', '{requirement_id}', '{issue_id,sub_issue_id}', true);
select app.secure_table('pilots');
select app.secure_table('pilot_solutions', '{pilot_id,solution_id}', '{}', true);
select app.secure_table('pilot_issues', '{pilot_id,issue_id}', '{}', true);
select app.secure_table('regulatory_decisions', '{}', '{pilot_id,solution_id,document_source_id}');
select app.secure_table('evidence_links', '{evidence_id}', '{issue_id,sub_issue_id,solution_id,pilot_id,precedent_id}', true);
select app.secure_table('assessments', '{}', '{issue_id,sub_issue_id,solution_id,pilot_id}');
select app.secure_table('investigation_actions', '{}', '{issue_id,sub_issue_id,assigned_community_id}');
select app.secure_table('challenges', '{}', '{issue_id,sub_issue_id,solution_id,pilot_id}');
select app.secure_table('contributions');
select app.secure_table('stakeholder_intelligence');
select app.secure_table('documents');
select app.secure_table('report_snapshots');
select app.secure_table('publication_requests');
select app.secure_table('publication_approvals', '{request_id}');

-- report snapshots may never be readable by someone who cannot read every included record
drop policy report_snapshots_select on app.report_snapshots;
create policy report_snapshots_select on app.report_snapshots for select using (
  app.can_read(id) and not exists (select 1 from unnest(included_record_ids) r where not app.can_read(r)));

drop function app.secure_table(text, text[], text[], boolean);
