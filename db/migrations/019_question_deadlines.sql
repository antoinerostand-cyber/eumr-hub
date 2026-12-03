-- 019 Question ↔ regulatory deadline: by which dated obligation must a question be resolved. Proposed links carry the
-- review status of their record (Submitted until validated). The back-planning uses the earliest linked deadline.
create table app.question_deadlines (
  id uuid primary key references app.records(id),
  sub_issue_id uuid not null references app.sub_issues(id),
  deadline_id uuid not null references app.instrument_deadlines(id),
  rationale text,
  unique (sub_issue_id, deadline_id)
);
create index question_deadlines_q on app.question_deadlines(sub_issue_id);
alter table app.question_deadlines enable row level security;
create policy question_deadlines_select on app.question_deadlines for select using (app.can_read(id) and app.can_read(sub_issue_id) and app.can_read(deadline_id));
create policy question_deadlines_insert on app.question_deadlines for insert with check (app.can_edit(id) and app.can_read(sub_issue_id) and app.can_read(deadline_id));
create policy question_deadlines_update on app.question_deadlines for update using (app.can_read(id) and app.can_edit(id));
create policy question_deadlines_delete on app.question_deadlines for delete using (app.can_edit(id));
grant select, insert, update, delete on app.question_deadlines to :app_role;
create trigger question_deadlines_rev after update on app.question_deadlines for each row execute function app.track_revision();
