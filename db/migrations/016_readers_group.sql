-- 016 "Readers" group: read-only access (level 1) to every record shared with the research team, in both workspaces,
-- including records created later. Restricted records (not shared with the team) stay invisible to readers.
insert into app.groups(slug, name, kind, description)
values ('readers', 'Readers (read-only)', 'team', 'Read-only access to everything shared with the research team (Oil & Gas and Coal). Cannot edit.')
on conflict (slug) do nothing;

-- existing team-shared records
insert into app.record_permissions(record_id, group_id, level)
select p.record_id, r.id, 1
from app.record_permissions p join app.groups t on t.id = p.group_id and t.slug = 'core-research-team', app.groups r
where r.slug = 'readers'
  and not exists (select 1 from app.record_permissions x where x.record_id = p.record_id and x.group_id = r.id);

-- future records: whenever a record is shared with the research team, readers get read access; un-sharing removes it
create function app.readers_follow_team() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
declare team uuid := (select id from app.groups where slug = 'core-research-team');
        readers uuid := (select id from app.groups where slug = 'readers');
begin
  if readers is null or team is null then return null; end if;
  if tg_op = 'INSERT' and new.group_id = team then
    insert into app.record_permissions(record_id, group_id, level, granted_by)
    select new.record_id, readers, 1, new.granted_by
    where not exists (select 1 from app.record_permissions x where x.record_id = new.record_id and x.group_id = readers);
  elsif tg_op = 'DELETE' and old.group_id = team then
    delete from app.record_permissions where record_id = old.record_id and group_id = readers and level = 1;
  end if;
  return null;
end $$;
create trigger record_permissions_readers after insert or delete on app.record_permissions
  for each row execute function app.readers_follow_team();
