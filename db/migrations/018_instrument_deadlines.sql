-- 018 Regulatory deadlines: each dated obligation an instrument sets (article, who must act, new date, previous date),
-- kept apart from procedural events (adoption, publication). A deadline from an agreed text is not yet binding.
create table app.instrument_deadlines (
  id uuid primary key references app.records(id),
  instrument_id uuid not null references app.legal_instruments(id),
  article text not null,                         -- e.g. Art. 28(1)
  obligation text not null,
  obligated_party text not null
    check (obligated_party in ('importers','union_producers_importers','operators','commission','member_states','other')),
  deadline_date date not null,
  previous_date date,                            -- date before the amendment, when the text gives it
  recurrence text,                               -- e.g. "then every year by 31 May"
  legal_status text not null default 'agreed_text' check (legal_status in ('in_force','agreed_text','proposal')),
  source_url text,
  note text
);
create index instrument_deadlines_idx on app.instrument_deadlines(instrument_id);

alter table app.instrument_deadlines enable row level security;
create policy instrument_deadlines_select on app.instrument_deadlines for select using (app.can_read(id) and app.can_read(instrument_id));
create policy instrument_deadlines_insert on app.instrument_deadlines for insert with check (app.can_edit(id) and app.can_read(instrument_id));
create policy instrument_deadlines_update on app.instrument_deadlines for update using (app.can_read(id) and app.can_edit(id));
create policy instrument_deadlines_delete on app.instrument_deadlines for delete using (app.can_edit(id));
grant select, insert, update, delete on app.instrument_deadlines to :app_role;
create trigger instrument_deadlines_rev after update on app.instrument_deadlines for each row execute function app.track_revision();
