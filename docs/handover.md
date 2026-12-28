# Handover — Phase A (private working prototype) + v04 monthly tracking

## Single status scale — status 2026-11-30

One status per question per month: **Open · Candidate solutions · Under validation · Partially resolved · Resolved** (grey = not
reviewed). Charts, dashboard, PDF and exports show only this scale and the month-on-month movement (progressed / stable / regressed);
the 27 Nov issue-level readiness and the former stages/verdicts are hidden (kept in the database). November converted with the more
prudent of the two former ratings — Oil & Gas: Open 3 · Candidate 42 · Under validation 12 · Partially resolved 4 · Resolved 0 ·
Not assessed 2; Coal: 1 · 41 · 6 · 6 · 0 · 0. Monthly review form: one status + setting + observation + next check + source.
Tests: `npm test` → **98 passed**; `npm run test:e2e` → **16 passed**.

## Commission implementing acts — status 2026-11-30

| Requirement | Status |
|---|---|
| Cross-cutting view *Commission acts* (`/acts`): one record per instrument — legal basis and version, nature, object, authority, status, planned/effective dates, official source, linked questions, cases, decision expected | Done |
| Law in force, agreed text and future acts kept apart | Done — IA-001 Regulation (EU) 2024/1787 (in force); IA-002 targeted amendment 2026/0325(COD) (agreed text); IA-003/004/005 implementing acts due 31 Dec 2027 (information transfer; sufficiently robust verification; third-country equivalence procedure) |
| Country procedure distinct from a later decision on a country | Done — `scope_kind` (IA-005 = procedure) |
| Consultation, adoption, OJ publication as separate dated events (actual / planned / provisional) | Done — EP position 26 Nov 2026 (actual), Council adoption 11 Dec 2026 (provisional), OJ (planned, date unknown) |
| Cases to submit with evidence state (evidence available / missing document / arbitration requested) | Done — CASE-001/002/003, status *proposed*, all *missing document*; IA-005 has no case yet |
| Initial data | `npx tsx scripts/seed-commission-acts.ts --commit` (re-run reuses the same records; reports unresolved question codes) |
| Regulatory deadlines (migration 018) | 12 dated obligations of the agreed amendment on IA-002, with previous date where the text states it; shown on Commission acts |
| Back-planning (migration 019) | `npx tsx scripts/seed-question-deadlines.ts --commit` proposes one deadline per question (85 links; 32 questions on obligations the amendment does not date have none). Page `/planning` + Excel export `/export/planning?format=xlsx`. Defaults: margin 6 months, steps 3/6/6/3 months, critical < 3 months. No responsible party (owner decision). Charts 6 (deadline timeline) and 7 (late list) in the Charts pack; both also on the dashboard (D39) |
| OIES update, Dec 2026 (migration 021, D40) | `npx tsx scripts/seed-update-2026-12-oies.ts --commit`: source R40, 3 deadlines of the Regulation in force on IA-001 (one undated), previous dates of Art. 12(3)(a)/(b) and 28(1), 8 proposed question → deadline links, OIES wording on 06.02, 11.02, 10.03. Idempotent; a removed link is not re-proposed |
| Issues #05 and #17 removed (migration 022, D41) | `npx tsx scripts/remove-issues-2026-12.ts --commit` deletes the issues, their questions, observations and links, cleans organisations' issue lists, and adds the take-over wording to 01.02, 02.02, 10.01, 13.02. Idempotent. Oil & gas now 19 issues / 57 questions; November: open 2 · candidate 37 · under validation 12 · partially resolved 4 · not assessed 2 |
| December 2026 review, OGMP input (D42) | `npx tsx scripts/review-2026-12-ogmp.ts --commit`: sources for the OGMP U&R and Level 5 Verification guidance, SOL-002 assessed, 3 proposed solution links, December 2026 opened as draft with 6 draft reviews (06.01, 06.02, 06.03, 09.01, 09.04, 10.03). Never overwrites an existing December review; refuses if December is closed |
| Issue #07 restructure (migration 023, D43) | `npx tsx scripts/restructure-07-2026-12.ts --commit`: deletes 07.03 (and legacy 07.04), swaps 07.01 ↔ 07.02 (accreditation first), renames #08 and #09, records draft December reviews of 07.01 and 07.02 if December is a draft. Idempotent. Oil & gas now 19 issues / 56 questions |
| Year plan (migration 024, D44) | Page *Year plan* (`/planning/year?month=2026-11&year=2027`): steps to launch per quarter, pilots missing, step Gantt, Excel export. Set each question's *Validation route* in Edit question; until then it is planned as a pilot or test "to confirm". With November 2026: 16 steps to launch in Q1 2027, 2 in Q2, 14 in Q3, 4 in Q4; 14 pilots missing |
| Clear question titles (D45) | `npx tsx scripts/retitle-questions-2026-12.ts --commit`: 55 oil & gas question titles replaced by plain-language titles (16.02 unchanged). Idempotent. Status map without the setting line |
| Coal titles, dashboard Gantt (D46) | Same script also retitles the 54 coal questions. Dashboard section 3 = Steps by month of the year plan |
| Draft month view, report (D47) | A draft month shows unreviewed questions with their latest earlier status (dashed); closed months unchanged. Monthly report button = charts 1, 6, 8 (year plan Gantt) |
| December sources (D48) | `npx tsx scripts/sources-2026-12-december.ts --commit`: 12 sources (oil & gas R43–R50; coal PECONS, IANOTE, POKROK, FFRP-ID), 14 Submitted question → source links to validate in the Review queue, 2 procedure events on IA-002, R40 public URL. Idempotent; no status change |
| ExxonMobil Permian R51 (D49) | Same script, re-run with `--commit`: adds R51 only and 3 Submitted links (11.02, 13.01, 09.01) to validate in Review. No status change |
| Source links on the proposals screen (D50) | Review → Proposals to validate → type "Source links": Validate or Remove each question → source link (17 pending from D48/D49). No script to run |
| Industry review (D51) | `npx tsx scripts/industry-2026-12.ts --commit`: 6 sources, 16 Submitted links (Review → Proposals to validate → Source links), December draft reviews of 10 questions (13.02, 20.03 → Under validation). Idempotent |
| Taxonomy review (D52) | `npm run db:migrate` (025), then `npx tsx scripts/restructure-2026-12-14.ts --commit`: #07 renumbered + new 07.01, 8 questions and #20 removed, new 09.03, 4 issue and 15 question titles, December statuses, 10.01 → Art. 29(4). Idempotent. To do: rewrite the success criteria of the retitled questions |
| Issues #15, #16, #19 restructured (migration 026, D53) | `npm run db:migrate`, then `npx tsx scripts/restructure-15-16-19-2026-12.ts --commit`: renames the three issues and eight questions; #15 keeps two questions (15.01 procedure and evidence, taking over the former 15.02 and 15.03; 15.02 criteria for robust equivalent verification); 19.03 becomes the public list of recognised registries. The former 15.02, 15.03 and 19.03 are deleted with their reviews and links (source and solution links of 15.02/15.03 move to 15.01); the new 15.02 and 19.03 start as not assessed. Proposed links (Submitted): 15.02 → IA-004 and Art. 28(5), 19.03 → Art. 28(1), 19.01 and 19.02 → IA-003. Validation route of 15.01 and 15.02: Commission act. Idempotent. Oil & gas now 19 issues / 55 questions |
| Change proposals and committee (migration 027, D54) | `npm run db:migrate`, no script. Admin: give the role `proposer` (or `committee`) to a reader, or tick it when inviting. Coordinator: open the month under Monthly review, set the meeting date under Committee, decide, then close the month. Monthly report = charts 1, 6, 8, 9 |
| Not done (owner decision: focus on implementing acts) | Interview source, UNEP/OGMP indicators, verifier profiles, M/624, NPL, pathway comparison, MiQ–OGMP question, Network of Competent Authorities, re-rating proposals |

Tests: `npm test` → 8 files, **98 passed**; `npm run test:e2e` → **16 passed**. Screenshots: `docs/screenshots/acts-*.png`.

## Coal workspace — status 2026-11-30

| Requirement | Status |
|---|---|
| Separate coal workspace with the same features (dashboard, charts + PDF, monthly review, editing, Changes, Excel export, backup) | Done — header switch *Oil & Gas / Coal* |
| Import of `RP_EUMR_Coal_Implementation_Register_v01_2026-11-30.xlsx` | Done — 18 issues, 54 questions, 54 November observations (G 1 · D 16 · S 25 · P 1 · U 11), 164 roles, 41 organisations, 39 sources, 10 solutions, 19 regulations; 0 errors, 0 warnings; re-import changes nothing |
| Coal items removed from oil & gas | Done — #21, 09.03, 22.02 retired (history kept); 22.03 kept (shared); 09.04 and 22.04 added; coal wording removed from #09/#22 texts. Oil & gas now 21 issues / 63 questions; November: G 2 · D 14 · S 29 · P 4 · U 12 · X 2 (the two new questions are not assessed yet) |
| Exports | One workbook per workspace (oil & gas in v04 format with a *Status* column; coal in the coal register format); both re-import with zero differences |
| Deferred (owner decision) | Filters by production type (onshore, offshore shallow/deep water, shale; coal types), producer/importer countries, OGMP Gold compliant volumes |

Tests: `npm test` → 7 files, **93 passed**; `npm run test:e2e` → **15 passed**. Screenshots: `docs/screenshots/coal-*.png`.

## Platform as source of record — status 2026-11-30

| Requirement | Status |
|---|---|
| A. Excel export of the full register in the v04 format (button + CLI), re-importable with zero differences | Done — Reports → *Download the register*; `npm run export:register`; tested (export → re-import: 0 inserted / 0 updated / 0 conflicts) |
| Old workbook cannot overwrite platform edits; platform-created records not duplicated on import | Done — tested |
| B. Backup / restore on Windows (`npm run db:backup`, `npx tsx scripts/restore.ts <file> --confirm`) | Done — verified round trip |
| C. Changes since a date (`/changes`), active questions editable (`/edit/question/<id>`, *Propose new question*) | Done — tested (integration + e2e) |

Tests: `npm test` → 6 files, **85 passed**; `npm run test:e2e` → **14 passed**; lint and typecheck clean.

## v04 update (monthly implementation tracker) — status 2026-11-30

| v04 requirement | Status |
|---|---|
| Import by sheet name / header name (no fixed header row), raw fields only, cached reference values used for reconciliation only | Done |
| 66 active questions (3 per issue), 69 legacy questions mapped once via the crosswalk, links preserved through aliases | Done — `docs/v04-migration-report.md` |
| Stored taxonomy version; migration applied once; repeat import idempotent; later curator edits preserved | Done |
| Stage dictionary (G/D/S/P/U/R/X, exact labels and colours) and independent full-test verdict (NA/N1/A2/T3/D4/E5, `NA` as text), merge rule | Done |
| Monthly revisit: open month, queue with last month’s milestone, review form (no new evidence / event / editorial), close with coverage, dated corrections | Done (`/monthly`) |
| Comparison: No review · First observation · Stage changed · Milestone update · No change recorded; editorial flagged separately; no carry-forward | Done |
| Five charts + narrative + PDF + CSV/XLSX from one calculation (`src/lib/monthly.ts`) | Done (`/charts`, `/export/month`) |
| Default view = latest closed month; reviewers may pick a draft month | Done |
| Restricted observations not inferable from X cells or movement | Done (tested) |

Tests: `npm test` → 4 files, **79 passed** (incl. 18 v04 acceptance tests); `npm run test:e2e` → **13 passed**.
Walkthrough screenshots: `docs/screenshots/v04-*.png` (December images come from the **test database** with synthetic records).

Known v04 limitations: distinct pilots are counted by setting (no curated observation→pilot link yet); role map is a
static 27 Nov baseline; per-component verdict editing exists for merged questions but component criteria are read
from the legacy questions; a correction can only amend an existing record of a closed month.

---


Status at 2026-11-27. Local only: nothing deployed, no external or paid service, no AI, no e-mail.

## Built (P0 / Phase A)

| Requirement (brief §13 Phase A, §14) | Status |
|---|---|
| Import actual workbook, validate counts/relationships, provenance, dry-run + explicit commit, idempotent, review log, checksum | Done — `docs/import.md` |
| Migrations, relational model (40 domain tables), controlled vocabularies with raw-value mappings | Done — `db/migrations`, `docs/data-dictionary.md` |
| Private login (invitation links, scrypt, DB sessions, throttle), record permissions with RLS | Done — MFA not yet |
| Dashboard computed from authorised data, drill-down links, status semantics | Done |
| Explorers: issues (+sub-issues, compare, impact–effort), communities, solutions (+compare, coverage matrix), organisations (+role map), regulations (+crosswalk), evidence (sources, items), pilots (+compare, template), actions, review, search | Done |
| CRUD for authorised researchers; link evidence/solutions/sources/pilots/precedents to issues and sub-issues; scope, gaps, next tests | Done (generic allow-listed forms; unlink audited) |
| Review status and disclosure permissions on every record; sharing page; history with diffs | Done |
| Challenges recorded without overwriting assessments; readiness changes need rationale → history | Done |
| Print-ready issue brief, executive report, meeting brief; restricted snapshots; CSV/XLSX exports | Done (PDF via browser print) |
| Public release model (two approvals, permission check, sanitised copy, withdrawal), disabled by default | Done (taxonomy releases only) |
| Backup/restore scripts, verified round trip | Done |
| Tests: unit, integration (import + permission matrix), e2e | Done — results below |

## Test results (last run)

```
npm run lint        → no problems
npm run typecheck   → no errors
npm test            → 3 files, 63 tests passed (unit 18, import 8, permission matrix 37)
npm run build       → compiled successfully
npm run test:e2e    → 10 passed (Playwright, Chromium)
npm audit --omit=dev → 0 vulnerabilities
```

E2E scenarios map to the brief's acceptance tests: anonymous blocked and public disabled (§14.7);
dashboard distribution 2/18/1/1/0 from data (§14.2); #03 workflow — view sub-issues, sources, solutions,
pilots, five roles; one evidence record linked to #03 and #19 without duplication; persists after
re-login; challenge queued without changing readiness; readiness change requires rationale (§14.3);
SOL-001 vs SOL-009 comparison with unknown-producer limitation and no regulatory decision; pilot not shown
as accepted or as proof of reductions (§14.4); Alberta/#12 research-lead filter, crosswalk entry
unreviewed (§14.5); reports and exports with IDs, filters, leading zeros, no-store (§14.6); unrelated
contributor sees no records/titles/counts and gets 404 by URL (§14.7); admin manages invitations but
cannot read content; invitation acceptance; security headers; mobile width and labelled controls (§14.9).

## Demonstration walkthrough

1. `npm run build && npm start`, sign in as `coordinator@example.org` / `local-demo-password`.
2. Dashboard (`docs/screenshots/01-dashboard.png`) → click a readiness cell to drill down.
3. Issues → filter *Commercial & Supply Chain*, expand sub-issues, export XLSX (`02-issues.png`).
4. Issue #03 (`03-issue-03.png`): record controls, sources, solutions with coverage, five roles, challenge form.
5. *Contribute evidence* → tick #03 and #19 → one record appears on both issues.
6. Solutions → compare SOL-001 and SOL-009 (`04-compare-trace-book.png`); coverage matrix (`05-coverage-matrix.png`).
7. Pilots → PIL-001 (`06-pilot.png`); Regulations (`07-regulations.png`); crosswalk → add a provision.
8. Reports → issue brief #03 (`08-issue-brief.png`) → save snapshot; print to PDF.
9. Any record → *Sharing & disclosure* (`09-sharing.png`) → grant/revoke named users or groups.
10. Sign in as `contributor.b@example.org` → no seed content visible; as `admin@example.org` → admin only.

## Known limitations (honest list)

- No MFA, password reset or e-mail; login throttle is in-memory (single instance).
- File uploads not implemented (`documents` table and RLS exist; no upload UI, scanning or storage).
- Lists are not paginated (fine for current volumes; add keyset pagination before thousands of rows per view).
- Contributor submission workflow (`/contribute`, `/my-contributions`), triage assignment, conflict-rule
  enforcement and notifications are Phase B (table `contributions` exists, no UI).
- Regulatory decisions: table and constraint ("accepted" requires written decision, authority, date,
  document) exist; no dedicated form yet.
- Vocabulary editing UI not built (coordinators can edit via SQL; RLS allows coordinator writes).
- Organisation alias approval UI not built; curators can link candidates manually (`assignment_org` link kind exists, not yet exposed on pages).
- Publication supports taxonomy releases only; no public search; public pages unstyled beyond basics.
- DOCX/server-side PDF exports not implemented (browser print only).
- Accessibility: semantic tables, labels, focus styles and contrast-aware palette; no full WCAG 2.2 AA audit performed.
- Admin can add themselves to a content group (audited) — needs two-person control before external use.

## Next steps for Phase B (gate: sponsor approval)

1. MFA (TOTP/WebAuthn), password reset, shared rate limiting.
2. Contributor workspace: submission form with disclosure preview, drafts, my-contributions, reviewer feedback.
3. Triage/assignment queues by community; conflict declarations enforced (no self-review of provider claims).
4. Structured regulatory decisions form; pilot assessment form based on the template.
5. Alias approval and group-splitting UI for the 32 ambiguous role names; vocabulary editor.
6. Uploads with allow-list, malware scanning, private storage and short-lived URLs.
7. Publication of approved case studies and general findings; public search over releases only.
8. Pagination, DOCX/PDF export, notification system (non-leaking subjects).
9. Independent security review; legal/governance launch checklist in `docs/operations.md`.
