-- 025 Removed questions carry the date their data was purged (applied_at), so a later decision can reuse a removed code
-- (D52, 14 Dec 2026: 07.03 is reused for verifier capacity) without an older removal script purging the new question.
alter table app.removed_questions add column applied_at timestamptz;
-- D43 (07.03) is already applied wherever no active 07.03 remains (a fresh database never imports it)
update app.removed_questions r set applied_at = now()
 where r.workspace = 'og' and r.code = '07.03'
   and not exists (select 1 from app.sub_issues s where s.workspace = 'og' and s.code = '07.03' and s.taxonomy_version = 'v03');
