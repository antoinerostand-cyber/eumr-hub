-- 004 "Not assessed" for evidence quality (stored as an empty set on records) and code allocators.
insert into app.vocab_terms(vocab, code, label, definition, sort_order)
values ('evidence_quality','not_assessed','Not assessed','No evidence type recorded. Stored as an empty set; shown as "Not assessed".',0);
insert into app.vocab_mappings(vocab, raw_value, code) values ('evidence_quality','Not assessed','not_assessed');

-- New top-level issue codes continue after the highest code ever allocated; never recycled.
create function app.next_issue_code() returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare v integer;
begin
  insert into app.code_counters(prefix, next_value)
    select 'ISSUE', coalesce(max(code::int), 0) + 1 from app.issues
    on conflict (prefix) do nothing;
  update app.code_counters set next_value = greatest(next_value, (select coalesce(max(code::int),0)+1 from app.issues)) + 1
   where prefix = 'ISSUE' returning next_value - 1 into v;
  return lpad(v::text, 2, '0');
end $$;

create function app.next_sub_issue_code(p_parent uuid) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare v integer; pcode text; k text;
begin
  if not app.can_read(p_parent) then raise exception 'parent issue not accessible'; end if;
  select code into pcode from app.issues where id = p_parent;
  k := 'SUB:' || pcode;
  insert into app.code_counters(prefix, next_value)
    select k, coalesce(max(split_part(code, '.', 2)::int), 0) + 1 from app.sub_issues where parent_issue_id = p_parent
    on conflict (prefix) do nothing;
  update app.code_counters set next_value = greatest(next_value,
      (select coalesce(max(split_part(code, '.', 2)::int),0)+1 from app.sub_issues where parent_issue_id = p_parent)) + 1
   where prefix = k returning next_value - 1 into v;
  return pcode || '.' || lpad(v::text, 2, '0');
end $$;

grant execute on function app.next_issue_code(), app.next_sub_issue_code(uuid) to :app_role;
