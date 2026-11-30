-- 006 v04: versioned sub-issue taxonomy (v02 legacy 69 → v03 active 66), lineage, monthly observations.
-- Existing sub-issues become taxonomy v02 (historical, 27 Nov baseline) and keep all their links.

-- ------------------------------------------------------------------ settings (stored schema / taxonomy version)
create table app.settings (key text primary key, value text not null, updated_at timestamptz not null default now());
insert into app.settings(key, value) values ('active_taxonomy', 'v02');
alter table app.settings enable row level security;
create policy settings_select on app.settings for select using (app.is_active_user());
grant select on app.settings to :app_role;

create function app.active_taxonomy() returns text language sql stable security definer set search_path = app, pg_temp as $$
  select coalesce((select value from app.settings where key = 'active_taxonomy'), 'v02')
$$;
grant execute on function app.active_taxonomy() to :app_role;

-- ------------------------------------------------------------------ vocab colours (exact v04 palette lives in data)
alter table app.vocab_terms add column fill text, add column text_color text;

insert into app.vocab_terms(vocab, code, label, definition, sort_order, fill, text_color) values
('impl_stage','G','Route unresolved','Review found no specific method for the central question.',1,'#F5C9C9','#632125'),
('impl_stage','D','Design proposed','An identifiable design exists; material choices remain.',2,'#F6DFB5','#553600'),
('impl_stage','S','Procedure specified','A rule, protocol or template gives actionable steps.',3,'#D5DEFA','#233764'),
('impl_stage','P','Fieldwork in progress','A named actor reports an actual test or deployment under way in a stated setting. Funding alone is insufficient.',4,'#B9E1EF','#124552'),
('impl_stage','U','Used in a named setting','A named operation, registry or field study has used the mechanism. Show the setting and residual question.',5,'#BDE5D2','#164B37'),
('impl_stage','R','Routine across target scope','Repeated operation and coverage meet the defined scope, including formal acceptance where required.',6,'#1A6248','#FFFFFF'),
('impl_stage','X','Not assessed','No documented review for that month.',7,'#E6E9ED','#34404B'),
('full_test','NA','Not assessed','No review completed. Exclude from the assessed denominator.',0,'#E5E7EB','#1F2937'),
('full_test','N1','No route documented','Review completed. No specific approach documented for the question.',1,'#F6CBCD','#651C28'),
('full_test','A2','Approach identified','A specific approach addresses the question. Record its limits.',2,'#FAE4B2','#523900'),
('full_test','T3','Under test','An identifiable test is examining the specific question.',3,'#CEE5F7','#123C5B'),
('full_test','D4','Demonstrated in a defined case','A completed case meets the written criterion in an identified setting.',4,'#BCE3D3','#124735'),
('full_test','E5','Established for the defined scope','The criterion is met across the defined scope, including formal acceptance wherever required.',5,'#176445','#FFFFFF'),
('source_review','baseline_refresh','18 Nov baseline; refresh before reliance',null,5,null,null);
insert into app.vocab_mappings(vocab, raw_value, code) values ('source_review','18 Nov baseline; refresh before reliance','baseline_refresh');

-- ------------------------------------------------------------------ versioned sub-issues
alter table app.sub_issues add column taxonomy_version text not null default 'v02' check (taxonomy_version in ('v02','v03'));
alter table app.sub_issues drop constraint sub_issues_code_key;
create unique index sub_issues_version_code_uq on app.sub_issues(taxonomy_version, code);
alter table app.sub_issues
  add column full_test_code text,            -- v03 verdict against the full success criterion (current reference)
  add column evidence_basis text,
  add column regulatory_status_text text,
  add column assessment_text text,           -- "Assessment and remaining evidence"
  add column source_urls text,               -- multiline URLs as supplied
  add column legacy_ids_raw text,
  add column review_date date;
create trigger sub_issues_vocab_v04 before insert or update on app.sub_issues for each row execute function app.check_vocab('full_test_code:full_test');

alter table app.issues add column baseline_update text, add column review_state_text text;

-- sub-issue code allocator: per taxonomy version (new sub-issues are created in the active version)
create or replace function app.next_sub_issue_code(p_parent uuid) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare v integer; pcode text; k text; ver text := app.active_taxonomy();
begin
  if not app.can_read(p_parent) then raise exception 'parent issue not accessible'; end if;
  select code into pcode from app.issues where id = p_parent;
  k := 'SUB:' || ver || ':' || pcode;
  insert into app.code_counters(prefix, next_value)
    select k, coalesce(max(split_part(code, '.', 2)::int), 0) + 1 from app.sub_issues where parent_issue_id = p_parent and taxonomy_version = ver
    on conflict (prefix) do nothing;
  update app.code_counters set next_value = greatest(next_value,
      (select coalesce(max(split_part(code, '.', 2)::int),0)+1 from app.sub_issues where parent_issue_id = p_parent and taxonomy_version = ver)) + 1
   where prefix = k returning next_value - 1 into v;
  return pcode || '.' || lpad(v::text, 2, '0');
end $$;

-- ------------------------------------------------------------------ lineage: legacy (v02) → active (v03)
create table app.sub_issue_lineage (
  id uuid primary key references app.records(id),
  legacy_sub_issue_id uuid not null unique references app.sub_issues(id),
  active_sub_issue_id uuid not null references app.sub_issues(id),
  label_27nov text,
  first_review text,
  final_code text,                 -- full-test code of this component in the v03 review
  reasoning text,
  sources text,
  check (legacy_sub_issue_id <> active_sub_issue_id)
);
create trigger sub_issue_lineage_vocab before insert or update on app.sub_issue_lineage for each row execute function app.check_vocab('final_code:full_test');
create index lineage_active_idx on app.sub_issue_lineage(active_sub_issue_id);

-- ------------------------------------------------------------------ review months
create table app.review_months (
  period text primary key check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'draft' check (status in ('draft','closed')),
  note text,
  opened_by uuid references app.users(id),
  opened_at timestamptz not null default now(),
  closed_by uuid references app.users(id),
  closed_at timestamptz
);
alter table app.review_months enable row level security;
create policy rm_select on app.review_months for select using (app.is_active_user());
-- opening and closing a month is a coordinator permission (separate from publishing)
create policy rm_insert on app.review_months for insert with check (app.has_role('coordinator'));
create policy rm_update on app.review_months for update using (app.has_role('coordinator'));
grant select, insert, update on app.review_months to :app_role;

create function app.review_month_audit() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.audit_events(actor_id, action, details)
  values (app.current_user_id(), case when tg_op = 'INSERT' then 'month.open' when new.status = 'closed' and old.status <> 'closed' then 'month.close' else 'month.update' end,
          jsonb_build_object('period', new.period, 'status', new.status));
  return new;
end $$;
create trigger review_months_audit after insert or update on app.review_months for each row execute function app.review_month_audit();

create function app.review_months_guard() returns trigger language plpgsql as $$
begin
  if not app.is_owner_session() and old.status = 'closed' and new.status <> 'closed' then
    raise exception 'a closed month cannot be reopened; record a correction instead';
  end if;
  if new.status = 'closed' and old.status <> 'closed' then
    new.closed_at := coalesce(new.closed_at, now());
    if not app.is_owner_session() then new.closed_by := app.current_user_id(); end if;
  end if;
  return new;
end $$;
create trigger review_months_bu before update on app.review_months for each row execute function app.review_months_guard();

-- ------------------------------------------------------------------ monthly observations (one current row per active question per month)
create table app.observations (
  id uuid primary key references app.records(id),
  period text not null references app.review_months(period),
  sub_issue_id uuid not null references app.sub_issues(id),
  impl_code text not null,
  setting text,
  observed_milestone text,
  next_milestone text,
  full_test_code text not null default 'NA',
  component_verdicts jsonb,        -- merged questions: {"07.02": "A2", "07.03": "N1"} by legacy ID
  evidence_basis text,
  regulatory_status_text text,
  sources text,
  review_date date,
  movement_note text,
  change_kind text not null check (change_kind in ('baseline','no_new_evidence','event','editorial','correction')),
  event_date date,
  owner_text text,                 -- attribution as supplied (imports); empty when unknown
  owner_user_id uuid references app.users(id),
  reviewer_id uuid references app.users(id),
  corrects_id uuid references app.observations(id),
  correction_reason text,
  is_current boolean not null default true,
  check (change_kind <> 'correction' or (corrects_id is not null and coalesce(correction_reason, '') <> ''))
);
create unique index observations_current_uq on app.observations(period, sub_issue_id) where is_current;
create index observations_sub_idx on app.observations(sub_issue_id);
create trigger observations_vocab before insert or update on app.observations for each row execute function app.check_vocab('impl_code:impl_stage', 'full_test_code:full_test');

-- only active-taxonomy questions receive monthly observations
create function app.observations_guard() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
declare st text;
begin
  if (select taxonomy_version from app.sub_issues where id = new.sub_issue_id) <> 'v03' then
    raise exception 'observations can only be recorded for active (v03) questions';
  end if;
  select status into st from app.review_months where period = new.period;
  if not app.is_owner_session() and st = 'closed' then
    if tg_op = 'INSERT' and new.change_kind <> 'correction' then
      raise exception 'month % is closed; record a dated correction instead', new.period;
    end if;
    if tg_op = 'UPDATE' then
      -- closed months are frozen; the only permitted change is superseding a row by a correction
      if (to_jsonb(new) - 'is_current') <> (to_jsonb(old) - 'is_current') or new.is_current = true then
        raise exception 'month % is closed; record a dated correction instead', new.period;
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' and not app.is_owner_session() then
    new.reviewer_id := app.current_user_id();
  end if;
  return new;
end $$;
create trigger observations_bi before insert or update on app.observations for each row execute function app.observations_guard();
create trigger observations_rev after update on app.observations for each row execute function app.track_revision();

-- ------------------------------------------------------------------ RLS for new content tables (same model as 002)
alter table app.sub_issue_lineage enable row level security;
create policy sub_issue_lineage_select on app.sub_issue_lineage for select using (app.can_read(id) and app.can_read(legacy_sub_issue_id) and app.can_read(active_sub_issue_id));
create policy sub_issue_lineage_insert on app.sub_issue_lineage for insert with check (app.can_edit(id) and app.can_read(legacy_sub_issue_id) and app.can_read(active_sub_issue_id));
create policy sub_issue_lineage_update on app.sub_issue_lineage for update using (app.can_edit(id));
grant select, insert, update on app.sub_issue_lineage to :app_role;
create trigger sub_issue_lineage_rev after update on app.sub_issue_lineage for each row execute function app.track_revision();

alter table app.observations enable row level security;
create policy observations_select on app.observations for select using (app.can_read(id) and app.can_read(sub_issue_id));
create policy observations_insert on app.observations for insert with check (
  app.can_edit(id) and app.can_read(sub_issue_id) and (app.has_role('reviewer') or app.has_role('researcher') or app.has_role('coordinator')));
create policy observations_update on app.observations for update using (app.can_edit(id) and app.can_read(sub_issue_id));
grant select, insert, update on app.observations to :app_role;

grant execute on all functions in schema app to :app_role;
