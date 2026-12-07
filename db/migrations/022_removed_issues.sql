-- 022 Issues removed from a workspace by decision of the project owner. The importer skips them (and everything that depends
-- on them) so that re-importing an old workbook does not bring them back; scripts/remove-issues-2026-12.ts deletes their data.
create table app.removed_issues (
  workspace text not null references app.workspaces(key),
  code text not null,
  title text not null,
  reason text not null,
  covered_by text not null,                      -- questions that now carry the content
  removed_on date not null,
  primary key (workspace, code)
);
grant select on app.removed_issues to :app_role;

insert into app.removed_issues(workspace, code, title, reason, covered_by, removed_on) values
  ('og', '05', 'Methane-intensity allocation',
   'Redundant with producer identification, complex chains and commingling (#01).',
   '05.01 → 01.02; 05.02 → 01.03; 05.03 → 01.02 (partial lots) and 10.01 (co-products)', '2026-12-07'),
  ('og', '17', 'Non-operated assets and joint ventures',
   'Almost all oil and gas assets are held in joint ventures: the issue is data access and transfer (#01, #02), not a separate topic.',
   '17.01 → 02.01, 02.02; 17.02 → 13.02 (repair authority); 17.03 → 01.01, 18.03', '2026-12-07');
