-- 009 New questions are created in whatever taxonomy version is active.
alter table app.sub_issues alter column taxonomy_version set default app.active_taxonomy();
