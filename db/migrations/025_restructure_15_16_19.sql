-- 025 Issues #15, #16 and #19 restructured by decision of the project owner (23 Dec 2026, D49, after discussion with
-- Thierry). 15.03 is removed (its content moves to 15.01). The former 15.02 and 19.03 are removed and replaced by new
-- questions with the same codes and a new subject; the importer skips the former questions (v03 code and the legacy v02
-- codes that only map to them) and everything that depends on them.
-- scripts/restructure-15-16-19-2026-12.ts applies the decision to the data.
insert into app.removed_questions(workspace, code, legacy_codes, title, reason, covered_by, removed_on) values
  ('og', '15.03', '{15.03}', 'International cooperation and recognition scope',
   'Merged: #15 keeps two questions, procedure and evidence (15.01) and criteria for robust equivalent verification (15.02).',
   'Scope of a recognition (products, territory, period): 15.01', '2026-12-23'),
  ('og', '15.02', '{15.02}', 'Evidence of equivalence and enforcement',
   'Replaced: 15.02 now covers the criteria for robust equivalent verification (new question, no history).',
   'Evidence of country-level equivalence and enforcement: 15.01', '2026-12-23'),
  ('og', '19.03', '{19.04}', 'Reporting interfaces and secure access',
   'Replaced: 19.03 now covers the public list of registries recognised for EUMR compliance (new question, no history).',
   'Not kept: secure transfer of reports to authorities is outside the new scope of #19', '2026-12-23')
on conflict do nothing;
