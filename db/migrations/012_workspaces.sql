-- 012 Workspaces: Oil & Gas ('og') and Coal ('coal') share the application, communities, accounts and permission
-- model, but each has its own issues, questions, actors, sources, solutions, regulations and monthly reviews.
-- Every existing row belongs to 'og'. Questions and issues can be retired from a workspace (kept as history).

create table app.workspaces (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  sort_order integer not null default 0,
  issue_prefix text not null default '',      -- 'C' for coal (C01); '' for oil & gas (01)
  verdict_notes jsonb,                        -- workspace-specific interpretation of each full-test verdict
  briefing jsonb                              -- short editorial summary shown on the dashboard [{topic, text}]
);
insert into app.workspaces(key, name, sort_order, issue_prefix) values ('og', 'Oil & Gas', 1, ''), ('coal', 'Coal', 2, 'C');
grant select on app.workspaces to :app_role;

-- ------------------------------------------------------------------ workspace column on top-level content
do $$
declare t text;
begin
  foreach t in array array['issues','sub_issues','sources','organisations','solutions','regulatory_precedents','pilots','evidence_items','investigation_actions'] loop
    execute format('alter table app.%I add column workspace text not null default %L references app.workspaces(key)', t, 'og');
    execute format('create index %I on app.%I(workspace)', t || '_ws_idx', t);
  end loop;
end $$;

-- coal identifiers carry a letter prefix (C01, C01.01)
alter table app.issues drop constraint issues_code_check;
alter table app.issues add constraint issues_code_check check (code ~ '^[A-Z]?[0-9]{2,}$');
alter table app.sub_issues drop constraint sub_issues_code_check;
alter table app.sub_issues add constraint sub_issues_code_check check (code ~ '^[A-Z]?[0-9]{2,}\.[0-9]{2,}$');

-- retirement: a question or issue moved out of a workspace stays readable as history, never deleted
alter table app.issues add column active boolean not null default true, add column retired_note text;
alter table app.sub_issues add column active boolean not null default true, add column retired_note text;

-- a question belongs to the workspace of its parent issue
create function app.sub_issue_workspace() returns trigger language plpgsql as $$
begin
  new.workspace := (select workspace from app.issues where id = new.parent_issue_id);
  return new;
end $$;
create trigger sub_issues_ws before insert or update of parent_issue_id on app.sub_issues for each row execute function app.sub_issue_workspace();

-- ------------------------------------------------------------------ review months per workspace
alter table app.observations drop constraint observations_period_fkey;
alter table app.review_months drop constraint review_months_pkey;
alter table app.review_months add column workspace text not null default 'og' references app.workspaces(key);
alter table app.review_months add primary key (workspace, period);
alter table app.observations add column workspace text not null default 'og' references app.workspaces(key);
alter table app.observations add constraint observations_month_fkey foreign key (workspace, period) references app.review_months(workspace, period);

create or replace function app.observations_guard() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
declare st text; q record;
begin
  select taxonomy_version, workspace, active into q from app.sub_issues where id = new.sub_issue_id;
  if q.taxonomy_version <> 'v03' then
    raise exception 'observations can only be recorded for active (v03) questions';
  end if;
  if not q.active and not app.is_owner_session() then
    raise exception 'this question has been retired from its workspace; no new review can be recorded';
  end if;
  new.workspace := q.workspace;
  select status into st from app.review_months where period = new.period and workspace = new.workspace;
  if not app.is_owner_session() and st = 'closed' then
    if tg_op = 'INSERT' and new.corrects_id is null then
      raise exception 'month % is closed; record a dated correction instead', new.period;
    end if;
    if tg_op = 'UPDATE' and ((to_jsonb(new) - 'is_current') <> (to_jsonb(old) - 'is_current') or new.is_current) then
      raise exception 'month % is closed; record a dated correction instead', new.period;
    end if;
  end if;
  if tg_op = 'INSERT' and not app.is_owner_session() then
    new.reviewer_id := app.current_user_id();
  end if;
  return new;
end $$;

create or replace function app.review_month_audit() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.audit_events(actor_id, action, details)
  values (app.current_user_id(), case when tg_op = 'INSERT' then 'month.open' when new.status = 'closed' and old.status <> 'closed' then 'month.close' else 'month.update' end,
          jsonb_build_object('period', new.period, 'workspace', new.workspace, 'status', new.status));
  return new;
end $$;

-- ------------------------------------------------------------------ code allocators
-- oil & gas issues: numeric codes only; coal issues: prefix + two digits (C19)
create or replace function app.next_issue_code(p_ws text) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare v integer; pre text; k text;
begin
  select issue_prefix into pre from app.workspaces where key = p_ws;
  if pre is null then raise exception 'unknown workspace %', p_ws; end if;
  k := 'ISSUE:' || p_ws;
  insert into app.code_counters(prefix, next_value)
    select k, coalesce(max(substring(code from length(pre) + 1)::int), 0) + 1 from app.issues where workspace = p_ws and code ~ ('^' || pre || '[0-9]+$')
    on conflict (prefix) do nothing;
  update app.code_counters set next_value = greatest(next_value,
      (select coalesce(max(substring(code from length(pre) + 1)::int), 0) + 1 from app.issues where workspace = p_ws and code ~ ('^' || pre || '[0-9]+$'))) + 1
   where prefix = k returning next_value - 1 into v;
  return pre || lpad(v::text, 2, '0');
end $$;
create or replace function app.next_issue_code() returns text language sql security definer set search_path = app, pg_temp as $$
  select app.next_issue_code('og')
$$;
grant execute on function app.next_issue_code(text) to :app_role;

-- ------------------------------------------------------------------ fields used by the coal register (generic, optional)
alter table app.sub_issues add column scope_text text;                    -- "Scope" (instrument / setting of the question)
alter table app.sources add column issuer text, add column locator text, add column review_date date;
alter table app.observations add column source_ids text;                 -- register source IDs cited by the review
alter table app.organisations add column source_ids text;
alter table app.stakeholder_assignments add column source_ids text;
alter table app.solutions add column evidence_type_text text;

-- workspace selected by the user for this request (set per transaction by the application; default oil & gas)
create function app.current_ws() returns text language sql stable as $$
  select coalesce(nullif(current_setting('app.workspace', true), ''), 'og')
$$;
grant execute on function app.current_ws() to :app_role;
