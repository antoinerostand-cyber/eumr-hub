-- 014 One status per question per month, on the validated readiness scale:
-- Open → Candidate solutions → Under validation → Partially resolved → Resolved (no review = Not assessed).
-- The implementation stage (G–R) and full-test verdict (N1–E5) stay stored but are no longer required or shown.

alter table app.observations add column readiness text;
alter table app.observations alter column impl_code drop not null;
create trigger observations_readiness_vocab before insert or update on app.observations for each row execute function app.check_vocab('readiness:readiness');

-- conversion of earlier reviews: the more prudent of the two former ratings
--   stage cap:   G → open · D, S → candidate · P → under validation · U → partially resolved · R → resolved
--   verdict cap: N1 → open · A2, T3 → under validation · D4 → partially resolved · E5 → resolved · NA → no cap
create function app.derive_readiness(p_stage text, p_verdict text) returns text language sql immutable as $$
  with s as (select case p_stage when 'G' then 1 when 'D' then 2 when 'S' then 2 when 'P' then 3 when 'U' then 4 when 'R' then 5 end as n),
       v as (select case p_verdict when 'N1' then 1 when 'A2' then 3 when 'T3' then 3 when 'D4' then 4 when 'E5' then 5 else 5 end as n)
  select case least(s.n, v.n) when 1 then 'open' when 2 then 'candidate_solutions' when 3 then 'under_validation' when 4 then 'partially_resolved' when 5 then 'resolved' end
  from s, v where s.n is not null
$$;
grant execute on function app.derive_readiness(text, text) to :app_role;

create function app.observations_fill_readiness() returns trigger language plpgsql as $$
begin
  if new.readiness is null then new.readiness := app.derive_readiness(new.impl_code, new.full_test_code); end if;
  return new;
end $$;
-- runs before the guard (trigger names fire in alphabetical order: observations_a… < observations_bi)
create trigger observations_a_fill_readiness before insert or update on app.observations for each row execute function app.observations_fill_readiness();

update app.observations set readiness = app.derive_readiness(impl_code, full_test_code) where readiness is null;

-- colours of the scale (red → green), used by the charts
update app.vocab_terms set fill = '#F5C9C9', text_color = '#632125' where vocab = 'readiness' and code = 'open';
update app.vocab_terms set fill = '#F6DFB5', text_color = '#553600' where vocab = 'readiness' and code = 'candidate_solutions';
update app.vocab_terms set fill = '#FFF1B8', text_color = '#5C4A00' where vocab = 'readiness' and code = 'under_validation';
update app.vocab_terms set fill = '#BDE5D2', text_color = '#164B37' where vocab = 'readiness' and code = 'partially_resolved';
update app.vocab_terms set fill = '#1A6248', text_color = '#FFFFFF' where vocab = 'readiness' and code = 'resolved';
update app.vocab_terms set fill = '#E6E9ED', text_color = '#34404B' where vocab = 'readiness' and code = 'not_assessed';
