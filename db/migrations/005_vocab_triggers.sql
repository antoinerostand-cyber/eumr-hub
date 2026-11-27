-- 005 Replace CHECK constraints that query app.vocab_terms with validation triggers.
-- Reason: CHECK constraints are evaluated during pg_restore before the vocabulary table is loaded,
-- which made backups unrestorable. Triggers are restored after data, and still validate every
-- insert/update. Raw-value mappings and labels remain editable configuration.

create function app.check_vocab() returns trigger language plpgsql as $$
declare
  spec text; col text; voc text; is_arr boolean; v jsonb; el text;
  row_json jsonb := to_jsonb(new);
begin
  foreach spec in array tg_argv loop
    col := split_part(spec, ':', 1);
    voc := split_part(spec, ':', 2);
    is_arr := right(voc, 2) = '[]';
    if is_arr then voc := left(voc, length(voc) - 2); end if;
    v := row_json -> col;
    if v is null or v = 'null'::jsonb then continue; end if;
    if is_arr then
      for el in select jsonb_array_elements_text(v) loop
        if not exists (select 1 from app.vocab_terms t where t.vocab = voc and t.code = el) then
          raise exception 'value "%" for %.% is not in vocabulary "%"', el, tg_table_name, col, voc using errcode = '23514';
        end if;
      end loop;
    elsif not exists (select 1 from app.vocab_terms t where t.vocab = voc and t.code = (v #>> '{}')) then
      raise exception 'value "%" for %.% is not in vocabulary "%"', v #>> '{}', tg_table_name, col, voc using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;

do $$
declare
  r record;
  m text[];
  specs jsonb := '{}'::jsonb;
  t text;
  args text;
begin
  for r in
    select c.conname, cl.relname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname = 'app' and c.contype = 'c' and pg_get_constraintdef(c.oid) ~ 'vocab_(all_)?ok'
  loop
    m := regexp_match(r.def, 'vocab_(all_)?ok\(''([a-z_]+)''::text, ([a-z_]+)\)');
    if m is null then raise exception 'unparsed constraint % on %: %', r.conname, r.relname, r.def; end if;
    specs := jsonb_set(specs, array[r.relname], coalesce(specs -> r.relname, '[]'::jsonb) ||
             to_jsonb(m[3] || ':' || m[2] || case when m[1] is not null then '[]' else '' end));
    execute format('alter table app.%I drop constraint %I', r.relname, r.conname);
  end loop;
  for t in select jsonb_object_keys(specs) loop
    select string_agg(quote_literal(x), ', ') into args from jsonb_array_elements_text(specs -> t) x;
    execute format('create trigger %I before insert or update on app.%I for each row execute function app.check_vocab(%s)', t || '_vocab', t, args);
  end loop;
end $$;
