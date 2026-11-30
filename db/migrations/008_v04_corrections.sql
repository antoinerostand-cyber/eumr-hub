-- 008 Corrections are linked rows (corrects_id + reason); change_kind keeps its real meaning
-- (event / no new evidence / editorial). New sub-issues are created in the active taxonomy.
alter table app.observations drop constraint observations_change_kind_check;
alter table app.observations drop constraint observations_check;
alter table app.observations add constraint observations_change_kind_check check (change_kind in ('baseline','no_new_evidence','event','editorial'));
alter table app.observations add constraint observations_correction_check check (corrects_id is null or coalesce(correction_reason, '') <> '');
alter table app.observations add constraint observations_event_check check (change_kind <> 'event' or event_date is not null or app.is_owner_session());

create or replace function app.observations_guard() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
declare st text;
begin
  if (select taxonomy_version from app.sub_issues where id = new.sub_issue_id) <> 'v03' then
    raise exception 'observations can only be recorded for active (v03) questions';
  end if;
  select status into st from app.review_months where period = new.period;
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

alter table app.sub_issues alter column taxonomy_version set default 'v03';
