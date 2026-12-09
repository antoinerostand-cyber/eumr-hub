-- 023 Questions removed or renumbered by decision of the project owner (9 Dec 2026, D43). The importer skips removed
-- questions (v03 code, and the legacy v02 codes that only map to them) and everything that depends on them.
-- scripts/restructure-07-2026-12.ts applies the decisions to the data (renumbering keeps each question's history).
create table app.removed_questions (
  workspace text not null references app.workspaces(key),
  code text not null,                            -- v03 code
  legacy_codes text[] not null default '{}',     -- v02 questions that only map to it
  title text not null,
  reason text not null,
  covered_by text not null,
  removed_on date not null,
  primary key (workspace, code)
);
grant select on app.removed_questions to :app_role;

create table app.renumbered_questions (
  workspace text not null references app.workspaces(key),
  old_code text not null,
  new_code text not null,
  title text not null,
  decided_on date not null,
  applied_at timestamptz,
  primary key (workspace, old_code)
);
grant select on app.renumbered_questions to :app_role;

insert into app.removed_questions(workspace, code, legacy_codes, title, reason, covered_by, removed_on) values
  ('og', '07.03', '{07.04}', 'Verification statement and acceptance',
   'Not needed: issue #07 keeps accreditation and verifier capacity only.',
   'Acceptance of verification statements by authorities: #14 (regulatory recognition)', '2026-12-09');

insert into app.renumbered_questions(workspace, old_code, new_code, title, decided_on) values
  ('og', '07.02', '07.01', 'Accreditation, independence and cross-border oversight', '2026-12-09'),
  ('og', '07.01', '07.02', 'Verifier competence, capacity and availability', '2026-12-09');
