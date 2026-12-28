-- 027 Change proposals and monthly validation committee (D54).
-- A person allowed to propose suggests a new value for one field of a question or an issue; nothing changes until
-- a coordinator records the committee's decision; members give their opinion. Proposals on the same field are stacked and settled in a review month, before it is closed.
-- Tables are read-only for the application role: every write goes through the functions below, which check the
-- caller's rights, so a proposal or a decision can never be edited afterwards.

-- ------------------------------------------------------------------ two capabilities (they never confer content access)
alter table app.role_grants drop constraint role_grants_role_check;
alter table app.role_grants add constraint role_grants_role_check
  check (role in ('admin','coordinator','researcher','reviewer','publisher','contributor','importer','proposer','committee'));

-- the composition of the committee is deliberately open: coordinators, plus anyone given the role "committee".
-- Members see the pile and give an opinion; only coordinators record decisions, because a decision changes content
-- that a member may not be allowed to edit.
create function app.is_committee() returns boolean language sql stable as $$
  select app.has_role('committee') or app.has_role('coordinator')
$$;
create function app.can_propose() returns boolean language sql stable as $$
  select app.has_role('proposer') or app.is_committee() or app.can_create()
$$;

-- ------------------------------------------------------------------ calendar of the review month
alter table app.review_months
  add column proposals_deadline date,       -- last day on which a proposal enters this month's pile (Paris time)
  add column committee_date date,
  add constraint review_months_committee_dates check (proposals_deadline <= committee_date);

-- ------------------------------------------------------------------ tables
create table app.change_proposals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  workspace text not null references app.workspaces(key),
  -- set null (not cascade): the decision log survives the deletion of a question by a restructuring script
  question_id uuid references app.sub_issues(id) on delete set null,
  issue_id uuid references app.issues(id) on delete set null,
  target_code text not null,                -- as they were when the proposal was made
  target_title text not null,
  field text not null,                      -- see app.proposal_fields(); 'other' = free suggestion, applied by hand
  base_value text,                          -- value when the proposal was made
  proposed_value text not null,
  rationale text not null,
  sources text,
  interest text,                            -- interest declared by the author
  minor boolean not null default false,     -- typo, broken link, obvious error: may be settled without the meeting
  status text not null default 'pending' check (status in ('pending','accepted','merged','rejected','withdrawn')),
  author_id uuid not null references app.users(id),
  created_at timestamptz not null default now(),
  check (question_id is null or issue_id is null)
);
create index change_proposals_question_idx on app.change_proposals(question_id);
create index change_proposals_issue_idx on app.change_proposals(issue_id);
create index change_proposals_pending_idx on app.change_proposals(workspace) where status = 'pending';

create table app.proposal_decisions (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references app.change_proposals(id),
  workspace text not null,
  period text not null,
  decision text not null check (decision in ('accepted','amended','merged','rejected','deferred')),
  reason text not null,
  before_value text,
  final_value text,
  merged_into uuid references app.change_proposals(id),
  fast_track boolean not null default false,
  own_proposal boolean not null default false,  -- decided by its author (committee of one)
  decided_by uuid not null references app.users(id),
  decided_at timestamptz not null default now(),
  done_at timestamptz,                      -- 'other' suggestions only: when the accepted change was made by hand
  done_by uuid references app.users(id),
  foreign key (workspace, period) references app.review_months(workspace, period)
);
create index proposal_decisions_proposal_idx on app.proposal_decisions(proposal_id);
create index proposal_decisions_month_idx on app.proposal_decisions(workspace, period);

create table app.proposal_opinions (
  proposal_id uuid not null references app.change_proposals(id),
  member_id uuid not null references app.users(id),
  stance text not null check (stance in ('for','against','unsure')),
  comment text,
  updated_at timestamptz not null default now(),
  primary key (proposal_id, member_id)
);

alter table app.change_proposals enable row level security;
alter table app.proposal_opinions enable row level security;
alter table app.proposal_decisions enable row level security;
-- the author sees their own proposals; the committee sees those on content it may read; nobody else sees any.
-- When the target has been deleted its access rights are unknown, so only coordinators (and the author) still see it.
create function app.sees_target(p_target uuid) returns boolean language sql stable as $$
  select case when p_target is null then app.has_role('coordinator') else app.is_committee() and app.can_read(p_target) end
$$;
create policy change_proposals_select on app.change_proposals for select using (
  app.is_active_user() and (author_id = app.current_user_id()
    or app.sees_target(coalesce(question_id, issue_id))));
create policy proposal_decisions_select on app.proposal_decisions for select using (
  exists (select 1 from app.change_proposals p where p.id = proposal_id));
-- opinions stay inside the committee
create policy proposal_opinions_select on app.proposal_opinions for select using (
  app.is_committee() and exists (select 1 from app.change_proposals p where p.id = proposal_id));
grant select on app.change_proposals, app.proposal_decisions, app.proposal_opinions to :app_role;

-- ------------------------------------------------------------------ helpers
-- fields that can be proposed (same lists as src/lib/changeProposals.ts, checked by a test)
create function app.proposal_fields(p_kind text) returns text[] language sql immutable as $$
  select case p_kind
    when 'question' then array['readiness','title','success_criterion','assessment_text','evidence_basis','regulatory_status_text','potential_contributors','validation_route','other']
    when 'issue' then array['title','definition','why_it_matters','evidence_narrative','unproven','next_test','assessment_scope','other']
  end
$$;

create function app.sees_draft_months() returns boolean language sql stable as $$
  select app.is_committee() or app.has_role('reviewer') or app.has_role('researcher')
$$;

-- texts are compared without regard to line-ending style or outer spaces (browsers send CRLF)
create function app.norm_text(t text) returns text language sql immutable as $$
  select nullif(btrim(replace(t, E'\r\n', E'\n'), E' \t\n\r'), '')
$$;

-- value now shown for a field; a status is the latest one up to p_period (drafts only for those who see them)
create function app.proposal_current(p_question uuid, p_issue uuid, p_field text, p_period text default null) returns text
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare v text;
begin
  if not app.can_read(coalesce(p_question, p_issue)) or p_field = 'other' then return null; end if;
  if p_question is not null and p_field = any(app.proposal_fields('question')) then
    if p_field = 'readiness' then
      select o.readiness into v from app.observations o join app.review_months m on m.workspace = o.workspace and m.period = o.period
       where o.sub_issue_id = p_question and o.is_current and o.readiness is not null and app.can_read(o.id)
         and (p_period is null or o.period <= p_period) and (m.status = 'closed' or app.sees_draft_months())
       order by o.period desc limit 1;
    else
      execute format('select %I::text from app.sub_issues where id = $1', p_field) into v using p_question;
    end if;
  elsif p_issue is not null and p_field = any(app.proposal_fields('issue')) then
    execute format('select %I::text from app.issues where id = $1', p_field) into v using p_issue;
  end if;
  return v;
end $$;

create function app.check_proposed_value(p_field text, p_value text) returns void language plpgsql stable as $$
begin
  if app.norm_text(p_value) is null then raise exception 'Enter the proposed text.' using errcode = 'EUM01'; end if;
  if length(p_value) > 20000 then raise exception 'The text is too long.' using errcode = 'EUM01'; end if;
  if p_field = 'title' and p_value ~ '[\r\n]' then raise exception 'A title must fit on one line.' using errcode = 'EUM01'; end if;
  if p_field = 'readiness' and p_value not in ('open','candidate_solutions','under_validation','partially_resolved','resolved') then
    raise exception 'Choose a status from the list.' using errcode = 'EUM01';
  end if;
  if p_field = 'validation_route' and p_value not in ('to_confirm','pilot_test','commission_act','commission_guidance','authority_decision','standard','other') then
    raise exception 'Choose a validation route from the list.' using errcode = 'EUM01';
  end if;
end $$;

-- ------------------------------------------------------------------ propose, withdraw
create function app.submit_proposal(p_kind text, p_target uuid, p_field text, p_value text, p_rationale text,
                                    p_sources text, p_interest text, p_minor boolean) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare t record; base text; c text; val text := app.norm_text(p_value);
begin
  if not app.is_active_user() or not app.can_propose() then raise exception 'You are not authorised to propose changes.' using errcode = 'EUM01'; end if;
  if not app.can_read(p_target) then raise exception 'This question or issue is not available.' using errcode = 'EUM01'; end if;
  if p_kind = 'question' then
    select code, title, workspace into t from app.sub_issues where id = p_target and active and taxonomy_version = app.active_taxonomy();
  elsif p_kind = 'issue' then
    select code, title, workspace into t from app.issues where id = p_target and active;
  end if;
  if t.code is null then raise exception 'This question or issue is not available.' using errcode = 'EUM01'; end if;
  if not coalesce(p_field = any(app.proposal_fields(p_kind)), false) then raise exception 'This field cannot be proposed.' using errcode = 'EUM01'; end if;
  perform app.check_proposed_value(p_field, val);
  if app.norm_text(p_rationale) is null then raise exception 'Explain why the change is needed.' using errcode = 'EUM01'; end if;
  if greatest(length(p_rationale), length(p_sources), length(p_interest)) > 20000 then raise exception 'The text is too long.' using errcode = 'EUM01'; end if;
  base := app.proposal_current(case when p_kind = 'question' then p_target end, case when p_kind = 'issue' then p_target end, p_field);
  if app.norm_text(base) = val then raise exception 'The proposed value is the same as the current one.' using errcode = 'EUM01'; end if;
  c := app.next_code('CP', 4, '-');
  insert into app.change_proposals(code, workspace, question_id, issue_id, target_code, target_title, field, base_value, proposed_value, rationale, sources, interest, minor, author_id)
  values (c, t.workspace, case when p_kind = 'question' then p_target end, case when p_kind = 'issue' then p_target end, t.code, t.title,
          p_field, base, val, app.norm_text(p_rationale), app.norm_text(p_sources), app.norm_text(p_interest),
          coalesce(p_minor, false) and p_field <> 'readiness', app.current_user_id());
  perform app.log_event('proposal.submit', 'change_proposals', null, jsonb_build_object('code', c));
  return c;
end $$;

create function app.withdraw_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare c text;
begin
  update app.change_proposals set status = 'withdrawn'
   where id = p_id and author_id = app.current_user_id() and app.is_active_user() and status = 'pending' returning code into c;
  if c is null then raise exception 'This proposal can no longer be withdrawn.' using errcode = 'EUM01'; end if;
  perform app.log_event('proposal.withdraw', 'change_proposals', null, jsonb_build_object('code', c));
end $$;

-- ------------------------------------------------------------------ opinion of a committee member (one each, can be changed)
create function app.give_opinion(p_id uuid, p_stance text, p_comment text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare p app.change_proposals;
begin
  if not app.is_active_user() or not app.is_committee() then raise exception 'Only the committee can give an opinion.' using errcode = 'EUM01'; end if;
  select * into p from app.change_proposals where id = p_id for share;
  if p.id is null or not app.sees_target(coalesce(p.question_id, p.issue_id)) then raise exception 'This proposal is not available.' using errcode = 'EUM01'; end if;
  if p.status <> 'pending' then raise exception 'This proposal has already been settled.' using errcode = 'EUM01'; end if;
  if p.author_id = app.current_user_id() then raise exception 'You wrote this proposal: the opinion must come from someone else.' using errcode = 'EUM01'; end if;
  if p_stance is null or p_stance not in ('for','against','unsure') then raise exception 'Choose an opinion.' using errcode = 'EUM01'; end if;
  if length(p_comment) > 20000 then raise exception 'The text is too long.' using errcode = 'EUM01'; end if;
  insert into app.proposal_opinions(proposal_id, member_id, stance, comment) values (p_id, app.current_user_id(), p_stance, app.norm_text(p_comment))
  on conflict (proposal_id, member_id) do update set stance = excluded.stance, comment = excluded.comment, updated_at = now();
end $$;

-- ------------------------------------------------------------------ decide (coordinators only)
-- p_decision: accept | reject | defer. p_final: text retained by the committee (differs from the proposal = amended).
-- p_expected: md5 of the current value the committee was looking at, so a later edit is never overwritten unseen.
-- p_merge: other pending proposals on the same field that this decision also settles.
create function app.decide_proposal(p_id uuid, p_period text, p_decision text, p_reason text, p_final text default null,
                                    p_expected text default null, p_merge uuid[] default '{}', p_fast_track boolean default false) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  p app.change_proposals; m app.change_proposals; me uuid := app.current_user_id(); reason text := app.norm_text(p_reason);
  target uuid; cur text; final text; outcome text; mid uuid; o app.observations; prev app.observations; rid uuid; note text;
begin
  if not app.is_active_user() or not app.has_role('coordinator') then raise exception 'Only a coordinator can record the decisions of the committee.' using errcode = 'EUM01'; end if;
  if p_decision is null or p_decision not in ('accept','reject','defer') then raise exception 'Unknown decision.' using errcode = 'EUM01'; end if;
  if reason is null then raise exception 'Give the reason for the decision: its author will read it.' using errcode = 'EUM01'; end if;
  select * into p from app.change_proposals where id = p_id for update;
  target := coalesce(p.question_id, p.issue_id);
  if p.id is null or not app.can_read_opt(target) then raise exception 'This proposal is not available.' using errcode = 'EUM01'; end if;
  if p.status <> 'pending' then raise exception 'This proposal has already been settled.' using errcode = 'EUM01'; end if;
  if p_fast_track and not p.minor then
    raise exception 'Only a minor correction can be settled outside the meeting.' using errcode = 'EUM01';
  end if;
  -- the lock makes a decision and the closing of its month exclude each other
  perform 1 from app.review_months where workspace = p.workspace and period = p_period and status = 'draft' for share;
  if not found then raise exception 'Decisions are recorded in an open review month.' using errcode = 'EUM01'; end if;

  if p_decision = 'accept' then
    if target is null then raise exception 'The question or issue has been deleted since: the proposal can only be rejected.' using errcode = 'EUM01'; end if;
    final := coalesce(app.norm_text(p_final), p.proposed_value);
    perform app.check_proposed_value(p.field, final);
    outcome := case when final = p.proposed_value then 'accepted' else 'amended' end;
    if p.field <> 'other' then
      if p.question_id is not null then perform 1 from app.sub_issues where id = target and active for update;
      else perform 1 from app.issues where id = target and active for update; end if;
      if not found then raise exception 'This question or issue is no longer active: the proposal can only be rejected.' using errcode = 'EUM01'; end if;
      cur := app.proposal_current(p.question_id, p.issue_id, p.field, p_period);
      if p_expected is distinct from md5(coalesce(cur, '')) then
        raise exception 'The current value changed while you were deciding. Check it below, then decide again.' using errcode = 'EUM01';
      end if;
      if p.field = 'readiness' then
        note := 'Committee decision on ' || p.code || ': ' || reason;
        select * into o from app.observations where sub_issue_id = target and period = p_period and is_current for update;
        if o.id is not null and not app.can_read(o.id) then
          raise exception 'A review for this question and month is already held by another reviewer.' using errcode = 'EUM01';
        elsif o.id is not null then
          update app.observations set readiness = final, movement_note = concat_ws(E'\n', app.norm_text(movement_note), note),
                 sources = nullif(concat_ws(E'\n', app.norm_text(sources), p.sources), '') where id = o.id;
        else
          -- setting, next step and sources are carried over; "what we observed" is left to the reviewer
          select * into prev from app.observations where sub_issue_id = target and period < p_period and is_current and readiness is not null and app.can_read(id)
           order by period desc limit 1;
          rid := gen_random_uuid();
          insert into app.records(id, record_type, owner_user_id, access_level) values (rid, 'observations', me, 'internal');
          insert into app.record_permissions(record_id, group_id, level, granted_by)
            select rid, g.id, case g.slug when 'coordinators' then 3 else 2 end, me from app.groups g where g.slug in ('core-research-team','coordinators');
          insert into app.observations(id, period, sub_issue_id, readiness, change_kind, setting, observed_milestone, next_milestone, sources, review_date, movement_note)
          values (rid, p_period, target, final, 'no_new_evidence', prev.setting, null, prev.next_milestone,
                  nullif(concat_ws(E'\n', app.norm_text(prev.sources), p.sources), ''), (now() at time zone 'Europe/Paris')::date, note);
        end if;
      elsif p.question_id is not null then
        execute format('update app.sub_issues set %I = $1 where id = $2', p.field) using final, target;
      else
        execute format('update app.issues set %I = $1 where id = $2', p.field) using final, target;
      end if;
    end if;
    update app.change_proposals set status = 'accepted' where id = p.id;
    insert into app.proposal_decisions(proposal_id, workspace, period, decision, reason, before_value, final_value, fast_track, own_proposal, decided_by)
    values (p.id, p.workspace, p_period, outcome, reason, cur, final, p_fast_track, p.author_id = me, me);
    foreach mid in array coalesce(p_merge, '{}') loop
      select * into m from app.change_proposals where id = mid for update;
      if m.id is null or m.id = p.id or m.status <> 'pending' or m.field <> p.field or coalesce(m.question_id, m.issue_id) is distinct from target then
        raise exception 'Only pending proposals on the same field can be settled together.' using errcode = 'EUM01';
      end if;
      update app.change_proposals set status = 'merged' where id = m.id;
      insert into app.proposal_decisions(proposal_id, workspace, period, decision, reason, before_value, final_value, merged_into, fast_track, own_proposal, decided_by)
      values (m.id, m.workspace, p_period, 'merged', reason, cur, final, p.id, p_fast_track, m.author_id = me, me);
    end loop;
  else
    if p_decision = 'reject' then update app.change_proposals set status = 'rejected' where id = p.id; end if;
    insert into app.proposal_decisions(proposal_id, workspace, period, decision, reason, fast_track, own_proposal, decided_by)
    values (p.id, p.workspace, p_period, case p_decision when 'reject' then 'rejected' else 'deferred' end, reason, p_fast_track, p.author_id = me, me);
  end if;
  perform app.log_event('proposal.' || p_decision, 'change_proposals', null, jsonb_build_object('code', p.code, 'period', p_period));
end $$;

-- an accepted 'other' suggestion is carried out by hand, then ticked off
create function app.mark_proposal_done(p_id uuid) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if not app.is_active_user() or not app.has_role('coordinator') then raise exception 'Only a coordinator can do this.' using errcode = 'EUM01'; end if;
  update app.proposal_decisions d set done_at = now(), done_by = app.current_user_id() from app.change_proposals p
   where p.id = p_id and p.field = 'other' and app.can_read_opt(coalesce(p.question_id, p.issue_id))
     and d.proposal_id = p.id and d.decision in ('accepted','amended') and d.done_at is null;
  if not found then raise exception 'Nothing to mark as done.' using errcode = 'EUM01'; end if;
end $$;

-- ------------------------------------------------------------------ "Changes of the month" (monthly report)
-- Readable by everyone who may read the question or issue; the author and the refused proposals are never disclosed.
create function app.month_decisions(p_period text)
returns table(kind text, code text, title text, field text, before_value text, final_value text, reason text, minor boolean, merged integer, done boolean)
language sql stable security definer set search_path = app, pg_temp as $$
  select case when p.question_id is not null then 'question' else 'issue' end, coalesce(q.code, i.code), coalesce(q.title, i.title), p.field,
         d.before_value, d.final_value, d.reason, d.fast_track,
         (select count(*)::int from app.proposal_decisions x where x.merged_into = p.id), p.field <> 'other' or d.done_at is not null
    from app.proposal_decisions d join app.change_proposals p on p.id = d.proposal_id
    join app.review_months m on m.workspace = d.workspace and m.period = d.period
    left join app.sub_issues q on q.id = p.question_id left join app.issues i on i.id = p.issue_id
   where d.period = p_period and d.workspace = app.current_ws() and d.decision in ('accepted','amended')
     and app.can_read(coalesce(p.question_id, p.issue_id))
     -- a status is shown only to those who may read the reviews it comes from
     and (p.field <> 'readiness' or not exists (select 1 from app.observations o where o.sub_issue_id = p.question_id and o.period <= d.period and not app.can_read(o.id)))
     and (m.status = 'closed' or app.sees_draft_months())
   order by 2, d.decided_at
$$;

grant execute on all functions in schema app to :app_role;
