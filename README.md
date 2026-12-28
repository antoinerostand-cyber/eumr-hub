# EUMR Implementation Knowledge Hub — private Phase A prototype

Issue-driven research and knowledge-sharing workspace for EU Methane Regulation (EU) 2024/1787
implementation, built from `RP_EUMR_Implementation_Register.xlsx` and the companion methodology.
**Private, invitation-only, local.** Nothing is deployed, published, e-mailed or sent to an AI service.

*Open conclusions, controlled evidence, collaborative investigation.*

## What it does (Phase A)

- Imports the actual workbook (22 issues, 69 sub-issues, 110 role mappings, 22 organisations/groups,
  9 solutions/leads, 41 sources) with an idempotent, dry-run-first importer and a review log.
- PostgreSQL is the source of record; **deny-by-default row-level security** on every content table,
  link, count, search and export. Admin roles never confer content access.
- Explorers: dashboard, issues (filter/sort/compare/export, impact–effort view), sub-issues,
  communities, solutions (compare, issue × solution coverage matrix), organisations and role map,
  regulatory benchmark and legal crosswalk, evidence (sources and evidence items), pilots
  (compare, printable template), investigation actions, review queue, full-text search.
- Authorised CRUD with versioned history, readiness changes requiring rationale, challenges that never
  overwrite assessments, per-record sharing (named users/groups, read/edit/manage) and disclosure flags.
- Print-ready issue brief, executive report and organisation/meeting brief; restricted dated snapshots;
  CSV/XLSX exports with formula-injection protection and leading zeros preserved.
- Publication workflow (two distinct publisher approvals, derived-publication permission, sanitised copy
  into a separate `pub` schema read by a separate DB role). Public pages **disabled by default**.

## Requirements

Node.js 22, PostgreSQL 16 (local install or `docker compose up -d db`). No paid service or account.

## Setup (fresh machine)

```bash
npm ci
```

```bash
cp .env.example .env    # then set DATABASE_ADMIN_URL to a local superuser connection
```

```bash
npm run db:setup        # creates roles eumr_owner / eumr_app / eumr_public and database eumr
```

```bash
npm run db:migrate
```

Place the workbook at `data/RP_EUMR_Implementation_Register.xlsx` (git-ignored), then:

```bash
npm run import                 # dry-run: counts, differences and review log; nothing written
```

```bash
npm run import -- --commit     # explicit commit; refuses if any error is found
```

v04 monthly tracker (after the v1 import, or on its own): place the tracker workbook in `data/`, then

```bash
npm run import -- --file data/RP_EUMR_Monthly_Implementation_Tracker_v04_2026-11-30.xlsx --commit
```

```bash
npm run users:demo             # LOCAL demo accounts (synthetic, example.org), password: local-demo-password
```

```bash
npm run build && npm start     # http://localhost:3000
```

Demo identities: `researcher@`, `coordinator@`, `reviewer@`, `publisher@`, `publisher2@`,
`contributor.a@`, `contributor.b@`, `colleague.a@`, `admin@` (all `@example.org`). Seed records are
shared with the *Core research team* group (edit) and *Taxonomy coordinators* (manage); contributors
and the admin are deliberately **not** members and therefore see no seed content.

Read-only readers: **Admin → Invite a user → tick "Read-only reader"** (Readers group; demo account `reader@`).
Contributors who propose changes: tick **"Can propose changes"** (role `proposer`); committee members: **"Committee member"**
(role `committee`). The monthly process is explained in the app under **Help**.
Real users: as `admin@example.org`, open **Admin → Invite a user**; the one-time invitation link is
shown on screen (no e-mail is sent). Add the user to groups to give content access.

## Two workspaces: Oil & Gas and Coal

The header switch (**Oil & Gas | Coal**) selects the workspace. Each has its own issues, questions, actors, sources,
solutions, regulations and monthly reviews; accounts, permissions and features are shared. Import the coal register once:

```bash
npm run import -- --file data/RP_EUMR_Coal_Implementation_Register_v01_2026-11-30.xlsx --commit
```

This also retires the coal-specific oil & gas items (#21, 09.03, 22.02 — kept as history) and adds the two validated
replacement questions 09.04 and 22.04. Exports and backups produce one workbook per workspace.

## Commission implementing acts

Menu **Commission acts**: the law in force, the agreed amendment and the implementing acts it provides for, with dated
events, linked questions and the cases to put to the Commission. Initial records (once, re-runnable):

```bash
npx tsx scripts/seed-commission-acts.ts --commit
```

The same script records the **regulatory deadlines** of the agreed amendment (Council doc. ST 16229/26). Menu **Back-planning**:
for each question, the deadline it must meet, the date by which it must be resolved (deadline − 6 months), the time still
needed from its status of the month (default durations per step) and the margin left; late and critical-path questions
first, Excel export. Proposed question → deadline links (validated on the proposals screen):

```bash
npx tsx scripts/seed-question-deadlines.ts --commit
npx tsx scripts/seed-update-2026-12-oies.ts --commit
npx tsx scripts/remove-issues-2026-12.ts --commit   # issues #05 and #17 removed (D41)
npx tsx scripts/review-2026-12-ogmp.ts --commit     # December review, OGMP reconciliation guidance (D42)
npx tsx scripts/restructure-07-2026-12.ts --commit  # issue #07: 07.03 removed, 07.01 ↔ 07.02 swapped; #08, #09 renamed (D43)
npx tsx scripts/retitle-questions-2026-12.ts --commit # clear question titles (D45)
npx tsx scripts/sources-2026-12-december.ts --commit  # December sources and proposed links (D48; ExxonMobil R51, D49)
npx tsx scripts/industry-2026-12.ts --commit          # industry review: sources, links, December reviews (D51)
npx tsx scripts/restructure-2026-12-14.ts --commit    # taxonomy review of 14 Dec: renumbering, removals, titles, statuses (D52)
npx tsx scripts/sources-2026-12-december.ts --commit  # December sources and proposed links (D48)
npx tsx scripts/restructure-15-16-19-2026-12.ts --commit  # #15, #16, #19 restructured: 15.03 removed, new 15.02 and 19.03 (D53; run npm run db:migrate first)
```

## The platform is the reference (Excel is an export)

Edit content in the application. To get a workbook: **Reports → Download the register (.xlsx)** (same sheets and
columns as the v04 tracker, plus all monthly reviews; only the records you may read), or

```bash
npm run export:register
```

**Changes** (menu) lists every creation and field change since a date, with before/after values.

Backup (database dump + checksum + Excel copy in `backups/`) and restore, on Windows too:

```bash
npm run db:backup
```

```bash
npx tsx scripts/restore.ts backups/eumr-YYYYmmddTHHMMSSZ.dump --confirm
```

## Tests

```bash
npm run lint && npm run typecheck
```

```bash
npm test               # unit + integration: rebuilds an isolated eumr_test DB from the workbook
```

```bash
npm run build && npm run test:e2e   # Playwright against eumr_test on port 3100
```

If Playwright cannot find its browser, set `PW_CHROMIUM=/path/to/chromium`.
Latest results: see `docs/handover.md`.

## Documentation

| File | Content |
|---|---|
| `docs/installation-windows.md` | Guide pas à pas pour Windows (`setup-windows.cmd`, `start-windows.cmd`) |
| `docs/v04-migration-report.md` | v04 migration and November reconciliation |
| `docs/handover.md` | Implementation summary (P0/P1/P2), test results, walkthrough, limitations, next steps |
| `docs/architecture.md` | Architecture, schema diagram, request flow, module layout |
| `docs/data-dictionary.md` | Every table and column (generated from the schema) |
| `docs/permissions.md` | Confidentiality model, threat model, permission test matrix |
| `docs/import.md` | Import procedure, mappings, seed-import report summary |
| `docs/operations.md` | Backup/restore, register export, environments, revocation, launch checklist |
| `docs/decisions.md` | Decision log |
| `deploy/` | Deployment configuration example (not deployed) |
