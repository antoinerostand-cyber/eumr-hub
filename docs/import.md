# Workbook import

## Procedure

1. Put the workbook in `data/` (git-ignored; raw workbook and staging restricted to the importing team).
2. `npm run import` — **dry-run** (default): reads, validates, executes the full upsert inside a
   transaction and **rolls back**; prints per-type inserted / updated / unchanged / conflicts and the log.
3. `npm run import -- --commit` — explicit commit. Refused (exit 2, nothing written) if any error exists.
4. `npm run import:report` writes the full markdown log to `data/import-report.md`.
5. Every run is recorded in `app.import_batches` (file name, SHA-256, mode, summary), raw rows with
   sheet/row provenance in `app.import_rows`, log lines in `app.import_log` (readable by `importer` role
   only; visible under Admin). **Import is not approval for publication**: all records are created
   private (`internal`, shared with *Core research team* edit / *Taxonomy coordinators* manage), `draft`.

## Reader

The workbook is produced by the Open XML SDK (prefixed `x:` elements, absolute relationship targets,
UTF-8 BOM, inline strings), which ExcelJS cannot read. `src/importer/read.ts` is a small
namespace-aware SpreadsheetML reader (JSZip + fast-xml-parser): every text cell is kept as a string,
formulas are never evaluated (formula cells are counted and reported), columns are located by **header
name** within the first 10 rows (row 4 in all record sheets). The `Readiness Overview` sheet (34
formula cells) is treated as a derived view and not imported; the dashboard recalculates from records.

## Idempotency and edit protection

Each imported record has a stable `import_key` (codes such as `01`, `01.01`, `SOL-001`, `R01`; organisation
name; `issue|role|ordinal` for role rows; composite keys for links) and an `import_hash` of the mapped
values. Re-import: same hash → unchanged; different hash and not edited in the platform → updated
(revision recorded); edited in the platform since import (`locally_modified`) → **kept**, reported as
`local_edit_preserved`. Records missing from a later workbook are never deleted (`absent_from_workbook`).
Human-facing codes are never renumbered or recycled; code counters continue after the highest imported code.

## Mappings (documented, editable in `app.vocab_mappings`)

| Workbook value | Stored as |
|---|---|
| Readiness: Open / Candidate solutions / Under validation / Partially resolved / Resolved | `open` … `resolved` (+ `not_assessed`) |
| Maturity: Not assessed, M1 – concept … M5 | `not_assessed`, `m1` … `m5` |
| Evidence quality (single value in workbook) | array of codes; "Not assessed" → empty array |
| Regulatory status | `not_assessed`, `non_binding_guidance`, `validation_sought`, … |
| Communities: full names and the Organisations-sheet abbreviations Commercial / MRV / Operations / Regulatory; "All four" | `CSC`, `MV`, `OE`, `RI` |
| Issue ID ranges `01–22` | expanded only to canonical IDs; unknown tokens → error |
| Source "URL / reference" | `uri` if http(s), otherwise `reference_note` and `is_public_source = false` |
| Publication date / edition | verbatim `edition_text` + structured date only when unambiguous (day/month/year precision) |
| Solution type "Benchmark research leads" (SOL-008) | solution kept + one `regulatory_precedents` **research lead** per jurisdiction, status `not_verified` |
| Solution type "Industrial pilot" (SOL-001) | solution kept + pilot `PIL-001`: results `not_reported`, regulatory `validation_sought`, environmental effect `unknown`, no decision |
| Role "Candidate organisations / groups" | original string preserved; organisation link **only on exact name match**; partial matches logged |
| Organisation kind | `group` if the name lists several entities (" / "), `cohort` if category says so, otherwise `unreviewed` |
| Issue interfaces | 6 `interface` links stated in methodology §2 (03–08, 08–14, 03–14, 05–10, 09–15, 11–13), with provenance |
| Imported readiness | also stored as the first `assessments` history entry (provisional) |

## Seed-import report (actual workbook, SHA-256 `c187e135…dc9b5a`)

Errors: **0**. Warnings: **35**. Baseline verified (not forced):

| Check | Result |
|---|---|
| Issue Register / Sub Issues / Stakeholder Roles / Organisations / Solutions and Pilots / Sources | 22 / 69 / 110 / 22 / 9 / 41 — all match |
| Issues per community | CSC 6, MV 6, OE 5, RI 5 — match |
| Issue readiness | Open 2, Candidate solutions 18, Under validation 1, Partially resolved 1, Resolved 0 — match |
| Sub-issue readiness | Open 25, Candidate 37, Under validation 5, Partially resolved 2 |
| Records created | 4 communities, 41 sources, 22 issues (109 source links), 69 sub-issues (309 source links), 91 readiness history entries, 22 organisations (54 community + 156 issue links), 110 role mappings (31 exact organisation links), 9 solutions (10 source + 48 issue links, 3 organisation links), 1 pilot (7 issue links), 6 research leads (78 issue links), 6 methodology interface links |
| Re-import of the same file | 0 inserted, 0 updated, 0 conflicts |

Warnings and points for curator review:

- **32 ambiguous candidate names** in Stakeholder Roles (e.g. "SLB" vs group "SLB / Baker Hughes",
  "EDF" vs "EDF Europe", "UNEP/IMEO" vs "UNEP/IMEO / OGMP 2.0") — not linked; approve aliases or split groups.
- **Personal data**: the OIES row names two individuals in "Potential contribution" → flagged
  `contains_personal_data`; must never appear on public pages.
- **SOL-008** has no source IDs.
- **Canada**: listed as a research lead in the methodology/brief but not in SOL-008 — not added (workbook
  is source of record); add via *Regulations → Add precedent* if confirmed.
- Info: R22, R23 and A01 are non-public references (no redistribution assumed); R33–R37 are not cited by
  any issue, sub-issue or solution; R01's note says "legal baseline for all 22 issues" but the Source IDs
  columns cite it for 13 issues (preserved as given); 3 rows classified as cohorts and several as groups;
  dates such as "Publication date to confirm" kept as text only.
