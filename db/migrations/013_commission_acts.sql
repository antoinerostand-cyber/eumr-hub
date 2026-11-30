-- 013 Commission implementing acts (and the legal instruments around them), with dated events, linked questions and the
-- concrete cases ("dossiers") to put to the Commission. Law in force, agreed text and future acts are kept apart.

create table app.legal_instruments (
  id uuid primary key references app.records(id),
  code text not null unique,                     -- IA-001
  workspace text not null default 'og' references app.workspaces(key),
  title text not null,                           -- object of the instrument
  instrument_kind text not null default 'implementing_act'
    check (instrument_kind in ('legislative_act','implementing_act','delegated_act','recommendation','guidance','other')),
  text_status text not null default 'future_act'
    check (text_status in ('in_force','agreed_text','proposal','future_act')),   -- law in force / agreed text / future act
  legal_basis text,                              -- article / empowering provision
  version_text text,                             -- version of the text the basis refers to
  authority text,
  status text not null default 'expected'
    check (status in ('expected','in_preparation','consultation','adopted','published','in_force','withdrawn')),
  scope_kind text not null default 'general'
    check (scope_kind in ('general','country_procedure','country_decision')),  -- a country procedure is not a decision on a country
  country text,
  due_date date,                                 -- date by which the act is due / planned
  effective_date date,
  official_url text,
  decision_expected text,                        -- the question the Commission is expected to settle
  notes text,
  parent_id uuid references app.legal_instruments(id),   -- e.g. the amending regulation that empowers the act
  fts tsvector generated always as (to_tsvector('english', coalesce(code,'') || ' ' || coalesce(title,'') || ' ' ||
      coalesce(legal_basis,'') || ' ' || coalesce(decision_expected,'') || ' ' || coalesce(notes,''))) stored
);
create index legal_instruments_fts on app.legal_instruments using gin(fts);

-- consultation, adoption and Official Journal publication are separate, dated events
create table app.instrument_events (
  id uuid primary key references app.records(id),
  instrument_id uuid not null references app.legal_instruments(id),
  event_kind text not null check (event_kind in ('proposal','agreement','consultation','parliament_position','council_adoption','adoption','oj_publication','entry_into_force','application','other')),
  event_date date,
  date_status text not null default 'actual' check (date_status in ('actual','planned','provisional')),
  source_url text,
  note text
);
create index instrument_events_idx on app.instrument_events(instrument_id);

create table app.instrument_questions (
  id uuid primary key references app.records(id),
  instrument_id uuid not null references app.legal_instruments(id),
  sub_issue_id uuid not null references app.sub_issues(id),
  rationale text,
  unique (instrument_id, sub_issue_id)
);

create table app.commission_cases (
  id uuid primary key references app.records(id),
  code text not null unique,                     -- CASE-001
  workspace text not null default 'og' references app.workspaces(key),
  title text not null,
  question_to_commission text,
  description text,
  status text not null default 'proposed' check (status in ('proposed','in_preparation','ready','submitted','answered','dropped')),
  unfavourable_outcome text,                     -- an unfavourable result or missing data access is recorded too
  data_access text,
  notes text,
  fts tsvector generated always as (to_tsvector('english', coalesce(code,'') || ' ' || coalesce(title,'') || ' ' ||
      coalesce(question_to_commission,'') || ' ' || coalesce(description,''))) stored
);

create table app.instrument_cases (
  id uuid primary key references app.records(id),
  instrument_id uuid not null references app.legal_instruments(id),
  case_id uuid not null references app.commission_cases(id),
  evidence_state text not null default 'missing_document'
    check (evidence_state in ('evidence_available','missing_document','arbitration_requested')),
  note text,
  unique (instrument_id, case_id)
);

-- row-level security: same model as every content table (record envelope + read access to both ends of a link)
alter table app.legal_instruments enable row level security;
create policy legal_instruments_select on app.legal_instruments for select using (app.can_read(id) and app.can_read_opt(parent_id));
create policy legal_instruments_insert on app.legal_instruments for insert with check (app.can_edit(id) and app.can_read_opt(parent_id));
create policy legal_instruments_update on app.legal_instruments for update using (app.can_read(id) and app.can_edit(id)) with check (app.can_edit(id) and app.can_read_opt(parent_id));
grant select, insert, update on app.legal_instruments to :app_role;
create trigger legal_instruments_rev after update on app.legal_instruments for each row execute function app.track_revision();

alter table app.commission_cases enable row level security;
create policy commission_cases_select on app.commission_cases for select using (app.can_read(id));
create policy commission_cases_insert on app.commission_cases for insert with check (app.can_edit(id));
create policy commission_cases_update on app.commission_cases for update using (app.can_read(id) and app.can_edit(id)) with check (app.can_edit(id));
grant select, insert, update on app.commission_cases to :app_role;
create trigger commission_cases_rev after update on app.commission_cases for each row execute function app.track_revision();

do $$
declare t text; a text; b text;
begin
  for t, a, b in values ('instrument_events', 'instrument_id', null), ('instrument_questions', 'instrument_id', 'sub_issue_id'), ('instrument_cases', 'instrument_id', 'case_id') loop
    execute format('alter table app.%I enable row level security', t);
    execute format('create policy %I on app.%I for select using (app.can_read(id) and app.can_read(%I)%s)', t || '_select', t, a, case when b is null then '' else format(' and app.can_read(%I)', b) end);
    execute format('create policy %I on app.%I for insert with check (app.can_edit(id) and app.can_read(%I)%s)', t || '_insert', t, a, case when b is null then '' else format(' and app.can_read(%I)', b) end);
    execute format('create policy %I on app.%I for update using (app.can_read(id) and app.can_edit(id))', t || '_update', t);
    execute format('create policy %I on app.%I for delete using (app.can_edit(id))', t || '_delete', t);
    execute format('create trigger %I after update on app.%I for each row execute function app.track_revision()', t || '_rev', t);
  end loop;
end $$;
grant select, insert, update, delete on app.instrument_events, app.instrument_questions, app.instrument_cases to :app_role;
