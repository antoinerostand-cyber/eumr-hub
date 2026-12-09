-- 024 How a question moves from "Candidate solutions" to "Under validation" (D44): a pilot or test, a Commission act,
-- Commission guidance, an authority decision, a standard or methodology, or another route. Set by the owner per question;
-- "to_confirm" until then (planned as a pilot or test, flagged "to confirm"). Used by the year plan (/planning/year).
alter table app.sub_issues add column if not exists validation_route text not null default 'to_confirm';
do $$ begin
  alter table app.sub_issues add constraint sub_issues_validation_route_check
    check (validation_route in ('to_confirm', 'pilot_test', 'commission_act', 'commission_guidance', 'authority_decision', 'standard', 'other'));
exception when duplicate_object then null; end $$;
