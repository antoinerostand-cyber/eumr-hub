# Decision log

| # | Decision | Alternatives | Consequences | Status |
|---|---|---|---|---|
| D1 | Next.js 15 + TypeScript, single app, server components and server actions; plain CSS | Supabase stack, separate API | No SaaS dependency; local-first; one deployable | Adopted |
| D2 | Self-hosted PostgreSQL 16 with **RLS as the primary authorisation layer**, three DB roles | App-only checks; Supabase RLS | Authorisation survives application bugs; every query must run in `withUser()` | Adopted |
| D3 | Record-envelope table (`app.records`) for all content and link rows | Per-table permission columns | Uniform policies, audit, provenance; one extra row per record | Adopted |
| D4 | Local authentication (invitation links, scrypt, opaque DB sessions) | Supabase Auth, OIDC | No external identity provider; MFA still to add | Adopted (Phase A) |
| D5 | Own SpreadsheetML reader instead of ExcelJS for import | ExcelJS (cannot read the file), SheetJS (not on npm registry), Python | Small reader with unit tests; ExcelJS still used to write exports | Adopted |
| D6 | (Superseded by D23 for content) Workbook is the source of record; methodology used only for explicit statements (interfaces, pilot description) | Merge brief/methodology lists (e.g. add Canada) | Discrepancies logged, not silently fixed | Adopted |
| D7 | Vocabulary validation by triggers referencing editable `vocab_terms` | Postgres enums; CHECK constraints | Labels/definitions editable; backups restorable (CHECK version broke restore) | Adopted (migration 005) |
| D8 | Imported solution↔issue tags stored with coverage `not_assessed` | Assume "direct" | No inherited coverage claims | Adopted |
| D9 | Research leads (SOL-008) materialised as `regulatory_precedents` with `record_kind = research_lead`, `not_verified` | Keep only as solution | Filterable by jurisdiction; never shown as documented precedents | Adopted |
| D10 | Public read model = copied, allow-listed snapshot in schema `pub` with separate role; disabled by default | Public views over private tables | No anonymous query against private tables | Adopted |
| D11 | Two distinct publisher approvals + derived-publication permission on every source record | Single editor | Proposed safeguard from the brief; sponsors to confirm | Proposed |
| D12 | Readiness changes require a rationale and create an assessment history entry | Free edits | Parent readiness stays an explicit judgement | Adopted |
| D13 | Reports rendered as print-ready HTML (browser print-to-PDF); snapshots stored as JSON | Server PDF/DOCX now | DOCX/PDF generation deferred to next iteration | Adopted (Phase A) |
| D14 | No AI, no external calls, no e-mail; invitation links shown to the admin | E-mail provider | Nothing leaves the machine | Adopted |
| D15 | v04: both taxonomies live in one table (`taxonomy_version` v02 legacy / v03 active), linked by `sub_issue_lineage` | Rewrite links onto new rows | Existing evidence, links and history stay on their original question and are surfaced on the successor as aliases; nothing is moved or lost | Adopted |
| D16 | Version-aware URLs: `/questions/<code>` = active, `/sub-issues/<code>` = historical (old bookmarks) with a successor banner | Single route | An old link to 07.03 lands on the right historical question | Adopted |
| D17 | One observation per active question per month; closed months frozen by a database trigger; corrections are new linked rows | Editable history | Prior reports stay reproducible; amendments are dated and attributed | Adopted |
| D18 | Comparison computed (not stored) from the stored observations of the month and of the immediately preceding calendar month | Stored movement field | One calculation path for screen, narrative, PDF and exports; no carry-forward | Adopted |
| D19 | Hidden observations behave exactly like missing ones (“No review”) | Show a lock badge | A restricted assessment cannot be inferred from an X cell or a movement badge | Adopted |
| D20 | “Distinct pilots” in fieldwork counted by distinct setting | Link each observation to a pilot record | Honest separation of questions vs pilots with the data available; a curated observation→pilot link can be added later | Adopted (provisional) |
| D21 | v04 Chart 1 shows the stage label and setting in each cell, as the addendum requires | Colour-only cells (earlier user preference) | The addendum takes precedence | Adopted |
| D23 | The **platform database is the source of record**; Excel becomes an export (full register in the v04 sheet/column format, re-importable with zero differences). Importer recognises platform-created records by natural key and treats identical content as unchanged | Keep editing Excel and re-importing | Edits survive new versions; one workbook format for sharing; old workbooks cannot overwrite platform edits | Adopted (2026-11-30) |
| D24 | Backup/restore as Node scripts (`db:backup`, `scripts/restore.ts --confirm`) locating PostgreSQL tools on Windows; every backup also writes the Excel register | Bash scripts | Works on the owner's Windows PC; a human-readable copy accompanies each backup | Adopted |
| D25 | Active (v03) questions edited through their own form (`question` entity, v04 fields); historical (v02) questions keep the legacy form at `/sub-issues/` | One form for both | Each taxonomy keeps its own fields; no legacy field shown for active questions | Adopted |
| D26 | One application, two **workspaces** (`og`, `coal`): every list, chart, month, search and export is scoped to the workspace chosen in the header; detail pages open in the record's own workspace | Separate coal application | One install, one backup, shared features; no mixing of counts | Adopted (owner decision 2026-11-30) |
| D27 | Coal-specific oil & gas items (#21, 09.03, 22.02 per the coal register's Legacy Crosswalk; 22.03 kept as shared) are **retired**, not deleted: excluded from oil & gas counts in every month (no November freeze, owner decision), readable with a "moved to coal" note | Freeze November; keep both | Oil & gas: 21 issues, 63 questions | Adopted |
| D28 | Replacement questions get **new IDs 09.04 and 22.04** (wording validated by the owner); 09.03/22.02 keep their coal meaning | Reuse 09.03 / 22.02 | IDs never recycled; old links stay unambiguous | Adopted |
| D29 | The coal register's "App Handoff" sheet is **not applied** (not validated): no scope facets, no `coal-v01` taxonomy name; coal uses the same stage/verdict codes, with its own wording kept as workspace notes | Apply the handoff | Filters (production type, countries, OGMP Gold volumes) deferred until both workspaces are validated | Adopted |
| D30 | Commission acts modelled as `legal_instruments` (with parent instrument, separate `instrument_events`, links to questions and to `commission_cases` with an evidence state); article numbers of the future acts left "to be checked against the OJ text" | Free-text notes on 16.02 | One place to track each expected decision, its test cases and its dates; nothing presented as law before publication | Adopted |
| D31 | **One status per question per month** on the validated scale Open → Candidate solutions → Under validation → Partially resolved → Resolved (no review = Not assessed); month-on-month movement = progressed / stable / regressed. No grade at issue level. Earlier reviews converted with the more prudent of the former stage (G–R) and verdict (N1–E5); those stay stored but are no longer shown or required | Two independent ratings (v04 addendum, D18/D21) | Owner decision 2026-11-30: simpler and comparable month to month; "Resolved" requires regulatory acceptance where needed. Supersedes the stage/verdict display of D18, D21 | Adopted (migration 014) |
| D32 | **Readers** group: level-1 (read) grant on every record shared with the research team, kept in sync by a trigger (also for future records); restricted records excluded; invitation form option "Read-only reader" | Per-record sharing by hand | External readers can be added in one step without edit rights | Adopted (migration 016) |
| D22 | Owner-session check uses the login role (`session_user`); trusted owner functions are recognised separately | `current_user` | Fixes a bypass of the closed-month guard found by the v04 tests | Adopted (migrations 010–011) |

## Open institutional decisions (brief §15) — defaults applied: private, provisional, no publication

- Sponsor, legal owner, platform name and branding; EDF-facilitated vs jointly governed.
- Data controller/processor, hosting (EU region proposed), retention, contributor terms, reuse licence, IP, costs.
- Initial users, community coordinators, review and publication authorities, conflict rules.
- Whether/when findings become public; release cadence and granularity.
- Legal crosswalk validation authority; impact/effort scale definitions; which claims need independent evidence.
- AI provider (if any); integration with existing institutional tools; required export formats.
