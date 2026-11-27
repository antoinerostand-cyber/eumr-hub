-- 003 Controlled vocabularies (editable by coordinators), raw workbook mappings and the public read model.

insert into app.vocab_terms(vocab, code, label, definition, sort_order) values
-- issue / sub-issue readiness (methodology §3; Readiness Overview definitions)
('readiness','not_assessed','Not assessed','No readiness judgement recorded yet for this record.',0),
('readiness','open','Open','No sufficiently documented route for the defined scope; not proof that no solution exists.',1),
('readiness','candidate_solutions','Candidate solutions','Potential approaches identified, but evidence or acceptance incomplete.',2),
('readiness','under_validation','Under validation','Testing of relevant solutions reported or underway; outcome not established.',3),
('readiness','partially_resolved','Partially resolved','Evidence supports a limited use case; general applicability not established.',4),
('readiness','resolved','Resolved','Sufficient evidence across defined scope, with regulatory acceptance where required.',5),
-- solution maturity
('maturity','not_assessed','Not assessed',null,0),
('maturity','m1','M1 – concept','Concept or design only.',1),
('maturity','m2','M2 – technical demonstration','Demonstrated technically outside a real commercial setting.',2),
('maturity','m3','M3 – real-world pilot','Tested on at least one real transaction or asset. Publication or marketing is not deployment.',3),
('maturity','m4','M4 – repeated deployment','Deployed repeatedly in comparable settings.',4),
('maturity','m5','M5 – demonstrated scalability','Shown to scale across the relevant scope.',5),
-- evidence quality / type (labels, not ratings; multiple allowed)
('evidence_quality','stakeholder_reported','Stakeholder-reported','Reported by a stakeholder; not independently validated.',1),
('evidence_quality','published_methodology','Published methodology',null,2),
('evidence_quality','published_case','Published case evidence',null,3),
('evidence_quality','published_legal_guidance','Published legal text / guidance','Workbook category retained; legal texts are not evidence of implementation.',4),
('evidence_quality','independent_assessment','Independent assessment',null,5),
('evidence_quality','audited_verified','Audited / verified evidence',null,6),
('evidence_quality','peer_reviewed','Peer-reviewed research',null,7),
-- regulatory status
('regulatory_status','not_assessed','Not assessed',null,0),
('regulatory_status','non_binding_guidance','Non-binding guidance',null,1),
('regulatory_status','under_discussion','Under discussion',null,2),
('regulatory_status','validation_sought','Validation sought','Validation by an authority has been requested; no decision recorded.',3),
('regulatory_status','accepted_defined_scope','Accepted for defined scope','Requires a linked written decision with authority, jurisdiction, date, scope and conditions.',4),
('regulatory_status','broader_recognition','Broader recognition documented','Requires linked decision evidence.',5),
-- legal instrument status
('instrument_status','not_verified','Not verified','Research lead; legal status not yet checked.',0),
('instrument_status','proposed','Proposed',null,1),
('instrument_status','adopted','Adopted / enacted',null,2),
('instrument_status','in_force','In force',null,3),
('instrument_status','applicable','Applicable',null,4),
('instrument_status','superseded','Superseded',null,5),
('instrument_status','other','Other reviewed state',null,6),
-- environmental effectiveness
('environmental_effect','unknown','Unknown','No evidence recorded on physical abatement.',0),
('environmental_effect','claimed','Claimed','Reductions claimed but not measured/verified.',1),
('environmental_effect','measured','Measured','Actual reductions measured against a documented baseline.',2),
('environmental_effect','not_applicable','Not applicable',null,3),
-- solution ↔ issue coverage
('coverage','not_assessed','Not assessed','Tag imported from the workbook; coverage not yet reviewed.',0),
('coverage','direct','Direct',null,1),
('coverage','partial','Partial',null,2),
('coverage','contextual','Contextual',null,3),
-- stakeholder roles (five perspectives)
('stakeholder_role','problem_owner','Problem owner',null,1),
('stakeholder_role','solution_provider','Solution provider',null,2),
('stakeholder_role','operational_user','Operational user',null,3),
('stakeholder_role','independent_evaluator','Independent evaluator',null,4),
('stakeholder_role','decision_authority','Decision authority',null,5),
-- products
('product','oil','Oil',null,1),('product','gas','Natural gas',null,2),('product','lng','LNG',null,3),('product','coal','Coal',null,4),
-- solution type (workbook values)
('solution_type','industrial_pilot','Industrial pilot',null,1),
('solution_type','methodology','Methodology',null,2),
('solution_type','operational_cases','Operational cases',null,3),
('solution_type','regulatory_guidance','Regulatory guidance',null,4),
('solution_type','institutional_research','Institutional research',null,5),
('solution_type','benchmark_research_leads','Benchmark research leads',null,6),
('solution_type','research_lead','Research lead',null,7),
('solution_type','technology','Technology',null,8),
('solution_type','scheme','Scheme / standard',null,9),
-- assessment status
('assessment_status','provisional','Provisional – validation required',null,1),
('assessment_status','approved','Approved for workspace',null,2),
-- source review state
('source_review','to_confirm','Currency / scope to confirm',null,1),
('source_review','reported_validation_required','Reported; independent validation required',null,2),
('source_review','follow_up_target','Follow-up target',null,3),
('source_review','reviewed','Reviewed',null,4),
-- review workflow (kept separate from publication)
('review_status','draft','Draft',null,1),
('review_status','submitted','Submitted',null,2),
('review_status','triaged','Triaged',null,3),
('review_status','in_review','In technical review',null,4),
('review_status','changes_requested','Changes requested',null,5),
('review_status','approved_workspace','Approved for authorised workspace',null,6),
('review_status','rejected','Rejected',null,7),
-- publication workflow
('publication_state','not_proposed','Not proposed',null,0),
('publication_state','proposed','Publication proposed',null,1),
('publication_state','approved','Publication approved',null,2),
('publication_state','published','Published',null,3),
('publication_state','corrected','Corrected',null,4),
('publication_state','withdrawn','Withdrawn',null,5);

-- raw workbook value → code (raw value is also preserved on each record's source_values)
insert into app.vocab_mappings(vocab, raw_value, code) values
('readiness','Open','open'),('readiness','Candidate solutions','candidate_solutions'),('readiness','Under validation','under_validation'),
('readiness','Partially resolved','partially_resolved'),('readiness','Resolved','resolved'),('readiness','Not assessed','not_assessed'),
('maturity','Not assessed','not_assessed'),('maturity','M1 – concept','m1'),('maturity','M2 – technical demonstration','m2'),
('maturity','M3 – real-world pilot','m3'),('maturity','M4 – repeated deployment','m4'),('maturity','M5 – demonstrated scalability','m5'),
('evidence_quality','Stakeholder-reported','stakeholder_reported'),('evidence_quality','Published methodology','published_methodology'),
('evidence_quality','Published case evidence','published_case'),('evidence_quality','Published legal text / guidance','published_legal_guidance'),
('evidence_quality','Independent assessment','independent_assessment'),('evidence_quality','Audited/verified evidence','audited_verified'),
('evidence_quality','Peer-reviewed research','peer_reviewed'),
('regulatory_status','Not assessed','not_assessed'),('regulatory_status','Non-binding guidance','non_binding_guidance'),
('regulatory_status','Under discussion','under_discussion'),('regulatory_status','Validation sought','validation_sought'),
('regulatory_status','Accepted for defined scope','accepted_defined_scope'),('regulatory_status','Broader recognition documented','broader_recognition'),
('stakeholder_role','Problem owner','problem_owner'),('stakeholder_role','Solution provider','solution_provider'),
('stakeholder_role','Operational user','operational_user'),('stakeholder_role','Independent evaluator','independent_evaluator'),
('stakeholder_role','Decision authority','decision_authority'),
('solution_type','Industrial pilot','industrial_pilot'),('solution_type','Methodology','methodology'),('solution_type','Operational cases','operational_cases'),
('solution_type','Regulatory guidance','regulatory_guidance'),('solution_type','Institutional research','institutional_research'),
('solution_type','Benchmark research leads','benchmark_research_leads'),('solution_type','Research lead','research_lead'),
('assessment_status','Provisional – validation required','provisional'),
('source_review','Currency / scope to confirm','to_confirm'),('source_review','Reported; independent validation required','reported_validation_required'),
('source_review','Follow-up target','follow_up_target');

-- community abbreviations used in the Organisations sheet (documented mapping, see docs/import.md)
insert into app.vocab_terms(vocab, code, label, sort_order) values
('community','CSC','Commercial & Supply Chain',1),('community','MV','Measurement & Verification',2),
('community','OE','Operations & Engineering',3),('community','RI','Regulatory & Institutional',4);
insert into app.vocab_mappings(vocab, raw_value, code, note) values
('community','Commercial & Supply Chain','CSC',null),('community','Measurement & Verification','MV',null),
('community','Operations & Engineering','OE',null),('community','Regulatory & Institutional','RI',null),
('community','Commercial','CSC','abbreviation in Organisations sheet'),('community','MRV','MV','abbreviation in Organisations sheet'),
('community','Operations','OE','abbreviation in Organisations sheet'),('community','Regulatory','RI','abbreviation in Organisations sheet');

-- ================================================================ public read model (sanitised snapshots only)
create table pub.releases (
  id uuid primary key default gen_random_uuid(),
  release_code text not null unique,
  kind text not null,
  title text not null,
  summary text,
  as_of date not null,
  published_at timestamptz not null default now(),
  status text not null default 'published' check (status in ('published','withdrawn')),
  withdrawn_at timestamptz
);

create table pub.release_items (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references pub.releases(id) on delete cascade,
  item_type text not null,
  item_code text not null,
  title text not null,
  body jsonb not null default '{}',
  sort_order integer not null default 0,
  unique (release_id, item_type, item_code)
);

-- the public role sees only published (not withdrawn) releases; no access to app.*
alter table pub.releases enable row level security;
alter table pub.release_items enable row level security;
create policy releases_public on pub.releases for select using (status = 'published');
create policy items_public on pub.release_items for select using (
  exists (select 1 from pub.releases r where r.id = release_id and r.status = 'published'));
grant select on pub.releases, pub.release_items to :public_role;

-- Publishing: two distinct publisher approvals; every source record must carry derived-publication
-- permission; payload is copied (snapshot), so later private edits never alter the public copy.
create function app.publish_request(p_request uuid) returns uuid
language plpgsql security definer set search_path = app, pub, pg_temp as $$
declare
  req app.publication_requests%rowtype;
  n_approvers integer;
  rel uuid;
  item jsonb;
  i integer := 0;
begin
  if not app.has_role('publisher') then raise exception 'publisher role required'; end if;
  if not app.can_manage(p_request) then raise exception 'manage permission on the request is required'; end if;
  select * into req from app.publication_requests where id = p_request for update;
  if req.status <> 'proposed' and req.status <> 'approved' then raise exception 'request is not awaiting publication'; end if;
  select count(distinct a.approver_id) into n_approvers
    from app.publication_approvals a join app.role_grants g on g.user_id = a.approver_id and g.role = 'publisher'
   where a.request_id = p_request;
  if n_approvers < 2 then raise exception 'two distinct publisher approvals are required (found %)', n_approvers; end if;
  if exists (select 1 from unnest(req.source_record_ids) s
             join app.records r on r.id = s
             where r.derived_publication_permission = 'not_granted') then
    raise exception 'a source record lacks derived-publication permission';
  end if;
  insert into pub.releases(release_code, kind, title, summary, as_of)
  values (req.code, req.kind, req.title, req.summary, current_date) returning id into rel;
  for item in select * from jsonb_array_elements(req.payload->'items') loop
    i := i + 1;
    insert into pub.release_items(release_id, item_type, item_code, title, body, sort_order)
    values (rel, item->>'type', item->>'code', item->>'title', coalesce(item->'body','{}'::jsonb), i);
  end loop;
  update app.publication_requests set status = 'published', release_id = rel where id = p_request;
  insert into app.audit_events(actor_id, action, record_type, record_id, details)
  values (app.current_user_id(), 'publication.publish', 'publication_requests', p_request, jsonb_build_object('release_id', rel));
  return rel;
end $$;

create function app.withdraw_release(p_request uuid) returns void
language plpgsql security definer set search_path = app, pub, pg_temp as $$
declare rel uuid;
begin
  if not app.has_role('publisher') or not app.can_manage(p_request) then raise exception 'not authorised'; end if;
  select release_id into rel from app.publication_requests where id = p_request;
  if rel is null then raise exception 'request has no release'; end if;
  update pub.releases set status = 'withdrawn', withdrawn_at = now() where id = rel;
  update app.publication_requests set status = 'withdrawn' where id = p_request;
  insert into app.audit_events(actor_id, action, record_type, record_id) values (app.current_user_id(), 'publication.withdraw', 'publication_requests', p_request);
end $$;

grant execute on all functions in schema app to :app_role;
-- the application role never writes to pub directly
revoke all on all tables in schema pub from :app_role;

-- default principals for seed data access (membership is managed in the admin UI)
insert into app.groups(slug, name, kind, description) values
('core-research-team', 'Core research team', 'team', 'Researchers maintaining the register. Receives edit access to imported seed records.'),
('coordinators', 'Taxonomy coordinators', 'team', 'Receives manage access (sharing, disclosure settings) to imported seed records.');
