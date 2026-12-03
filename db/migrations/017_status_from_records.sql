-- 017 Status computed from records: evidence kind (a test in progress vs a demonstrated result) and pilot ↔ question links.
alter table app.evidence_items add column evidence_kind text not null default 'other'
  check (evidence_kind in ('other','test_in_progress','demonstrated_result'));

create table app.pilot_questions (
  id uuid primary key references app.records(id),
  pilot_id uuid not null references app.pilots(id),
  sub_issue_id uuid not null references app.sub_issues(id),
  rationale text,
  unique (pilot_id, sub_issue_id)
);
alter table app.pilot_questions enable row level security;
create policy pilot_questions_select on app.pilot_questions for select using (app.can_read(id) and app.can_read(pilot_id) and app.can_read(sub_issue_id));
create policy pilot_questions_insert on app.pilot_questions for insert with check (app.can_edit(id) and app.can_read(pilot_id) and app.can_read(sub_issue_id));
create policy pilot_questions_update on app.pilot_questions for update using (app.can_read(id) and app.can_edit(id));
create policy pilot_questions_delete on app.pilot_questions for delete using (app.can_edit(id));
grant select, insert, update, delete on app.pilot_questions to :app_role;
create trigger pilot_questions_rev after update on app.pilot_questions for each row execute function app.track_revision();
