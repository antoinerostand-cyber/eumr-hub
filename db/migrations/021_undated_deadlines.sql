-- 021 A deadline may be undated (e.g. a delegated act the text provides for without a date). Undated deadlines are
-- listed but never used by the back-planning.
alter table app.instrument_deadlines alter column deadline_date drop not null;
