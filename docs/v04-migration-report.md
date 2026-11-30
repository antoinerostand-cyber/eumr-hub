# v04 migration report — monthly implementation tracker

Source: `RP_EUMR_Monthly_Implementation_Tracker_v04_2026-11-30.xlsx` (SHA-256 `86d002b0…3a4`), applied to a database
holding the v1 register (69-question taxonomy). Replayed end to end on a scratch database on 2026-11-30.

## Commands

```bash
npm run db:migrate
```

```bash
npm run import -- --file data/RP_EUMR_Monthly_Implementation_Tracker_v04_2026-11-30.xlsx            # dry-run + reconciliation
```

```bash
npm run import -- --file data/RP_EUMR_Monthly_Implementation_Tracker_v04_2026-11-30.xlsx --commit   # explicit commit
```

Migrations 006–011 add: versioned sub-issues (`taxonomy_version` v02/v03, unique per version), `sub_issue_lineage`,
`review_months`, `observations` (one current row per active question per month, closed-month guard, corrections),
stage/verdict dictionaries with colours, and the stored setting `active_taxonomy`.

## Dry-run on the existing (v1) database

| record type | inserted | updated | unchanged | conflicts |
|---|---:|---:|---:|---:|
| sub_issues | 66 (active v03) | 69 (legacy marked v02, v04 baseline text) | 0 | 0 |
| sub_issue_lineage | 69 | 0 | 0 | 0 |
| observations (2026-11) | 66 | 0 | 0 | 0 |
| sub_issue_sources | 25 (active ↔ registered sources, exact URL match) | 0 | 309 | 0 |
| issues | 0 | 22 (v04 column wording; absent columns left untouched) | 0 | 0 |
| sources | 0 | 40 (“Date / version”, review state) | 1 | 0 |
| assessments | 0 | 22 | 69 | 0 |
| organisations | 0 | 1 | 21 | 0 |
| all other link tables | 0 | 0 | unchanged | 0 |

Errors **0** · warnings **53** · commit refused automatically if any error exists.

## Checks and reconciliation (all from stored records, formulas never executed)

- Issue Register 22 · Stakeholder Roles 110 · Organisations 22 · Solutions 9 · Sources 41 — match.
- Active taxonomy v03: **66 unique questions, exactly three per issue**; four communities.
- Crosswalk: **all 69 legacy questions mapped exactly once** to 66 active ones. Merges: 07.02+07.03→07.02,
  07.04→07.03; 16.02+16.04→16.02; 19.02+19.03→19.02, 19.04→19.03. Display codes that persist with a new meaning
  (e.g. 07.03) are kept apart by taxonomy version and by URL (`/sub-issues/07.03` legacy, `/questions/07.03` active).
- Dictionaries: stages G/D/S/P/U/R/X with exact labels and colours from Monthly Guide; verdicts NA/N1/A2/T3/D4/E5 from
  Status Key, with the literal text `NA` preserved.
- **November 2026:** stages G 2 · D 14 · S 31 · P 4 · U 15 · R 0 · X 0; verdicts N1 3 · A2 56 · T3 3 · D4 4 · E5 0 · NA 0.
- **Monthly Detail (cached workbook values): 66/66 rows match** the app's derived stage, label, setting, verdict and
  movement (“First observation”). **Monthly Map: all 7 stage counts match.**
- Merge rule re-checked: 07.02 components A2 + N1 → N1 (matches the supplied verdict); 16.02 and 19.02 A2 + A2 → A2.
- Stored schema version moved v02 → v03 once; a repeat import reports “internal IDs retained, no migration re-applied”
  and inserts/updates nothing (66 observations, 69 lineage rows, 135 sub-issues unchanged).
- A record linked to legacy 07.03 before the migration (synthetic test fixture) survives and appears on active 07.02.

## Warnings for curator review

| Count | Topic | Action suggested |
|---:|---|---|
| 32 | Ambiguous candidate actor names (unchanged from v1) | Approve aliases or split groups |
| 13 | `issue_sources` links to **A01** exist from the v1 import but A01 is no longer listed in v04 “Baseline source IDs” | Kept (never deleted); confirm removal deliberately |
| 5 | Active questions 01.01, 01.02, 02.03, 03.01, 14.02 cite a **private ChatGPT library file** | Shown as “private reference”, never as a public source; replace with a shareable citation |
| 1 | OIES row names individuals | Personal data flag kept |
| 2 | SOL-008 without sources; Canada named in the methodology only | Unchanged from v1 |

## Excluded by design

Readiness Overview and Coding Handoff (v03 views) are not used for implementation-stage calculations; the 27 Nov
issue-level readiness is kept and labelled “27 Nov baseline (historical)”. No trend is inferred from v03.
