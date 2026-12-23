import { describe, expect, it } from "vitest";
import { runImport } from "../../src/importer/apply";
import { WORKBOOK, WORKBOOK_V04 } from "../setup/testdb";
import { readWorkbook } from "../../src/importer/read";
import { EXPECTED_HEADERS } from "../../src/importer/plan";
import { splitList } from "../../src/importer/parse";
import { as, owner, U } from "./helpers";

// oil & gas workspace (the coal register is imported into its own workspace by the test setup)
const count = (table: string) => owner(async (c) => Number((await c.query(`select count(*) from app.${table} where workspace = 'og'`)).rows[0].count));

describe("workbook import (actual data)", () => {
  it("reproduces the baseline counts", async () => {
    // 22 issues in the workbook; #05 and #17 removed by the owner on 7 Dec 2026 (D41), with their 3 + 3 questions in v02 and v03
    expect(await count("issues")).toBe(20);
    // v03 = 66 imported questions + 2 replacement questions added when coal-specific ones moved to the coal workspace, − 6 removed, − 07.03 (and its legacy 07.04) removed (D43), − 15.03 (and legacy 15.03) removed, former 15.02 and 19.03 (and legacy 15.02, 19.04) replaced by new questions (D49)
    const ver = await owner((c) => c.query(`select taxonomy_version v, count(*)::int n, count(*) filter (where active)::int a from app.sub_issues where workspace = 'og' group by 1 order by 1`));
    expect(ver.rows).toEqual([{ v: "v02", n: 59, a: 59 }, { v: "v03", n: 60, a: 55 }]);
    expect(Number((await owner((c) => c.query(`select count(*) from app.communities`))).rows[0].count)).toBe(4);
    expect(Number((await owner((c) => c.query(`select count(*) from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.workspace = 'og'`))).rows[0].count)).toBe(100); // 5 roles × 20 issues
    expect(await count("organisations")).toBe(22);
    // imported solutions (records created later in the platform are excluded)
    expect(Number((await owner((c) => c.query(`select count(*) from app.solutions s join app.records r on r.id = s.id where s.workspace = 'og' and r.source_row is not null`))).rows[0].count)).toBe(9);
    // imported sources (other suites may add records in the platform)
    expect(Number((await owner((c) => c.query(`select count(*) from app.sources s join app.records r on r.id = s.id where s.workspace = 'og' and r.source_row is not null`))).rows[0].count)).toBe(41);
  });

  it("preserves IDs with leading zeros and links every sub-issue to its parent", async () => {
    const r = await owner((c) => c.query(`select string_agg(code, ',' order by code) as codes from app.issues where workspace = 'og'`));
    expect(r.rows[0].codes.split(",")).toEqual(Array.from({ length: 22 }, (_, i) => String(i + 1).padStart(2, "0")).filter((c) => c !== "05" && c !== "17"));
    const bad = await owner((c) => c.query(`select s.code from app.sub_issues s join app.issues i on i.id = s.parent_issue_id where s.code not like i.code || '.%'`));
    expect(bad.rowCount).toBe(0);
    const sol = await owner((c) => c.query(`select s.code from app.solutions s join app.records r on r.id = s.id where s.workspace = 'og' and r.source_row is not null order by s.code`));
    expect(sol.rows.map((x) => x.code)).toEqual(["SOL-001", "SOL-002", "SOL-003", "SOL-004", "SOL-005", "SOL-006", "SOL-007", "SOL-008", "SOL-009"]);
    const src = await owner((c) => c.query(`select count(*) from app.sources where code in ('R01','A01','A02')`));
    expect(Number(src.rows[0].count)).toBe(3);
  });

  it("computes community and readiness distributions from records (not hard-coded)", async () => {
    const comm = await owner((c) => c.query(`select c.name, count(*)::int n from app.issues i join app.communities c on c.id = i.lead_community_id where i.workspace = 'og' group by 1 order by 1`));
    expect(Object.fromEntries(comm.rows.map((r) => [r.name, r.n]))).toEqual({
      "Commercial & Supply Chain": 4, "Measurement & Verification": 6, "Operations & Engineering": 5, "Regulatory & Institutional": 5,
    });
    const rd = await as(U.researcher, async (db) => (await db.query(`select readiness, count(*)::int n from app.issues where workspace = 'og' group by 1`)).rows);
    expect(Object.fromEntries(rd.map((r) => [r.readiness, r.n]))).toEqual({ open: 1, candidate_solutions: 17, under_validation: 1, partially_resolved: 1 });
  });

  it("preserves role strings and source links; links organisations only on exact names", async () => {
    const roles = await owner((c) => c.query(`select role, count(*)::int n from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.workspace = 'og' group by 1`));
    expect(roles.rows.every((r) => r.n === 20)).toBe(true);
    const orig = await owner((c) => c.query(`select candidate_text from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.code = '01' and a.role = 'problem_owner'`));
    expect(orig.rows[0].candidate_text).toBe("EU importers; traders");
    const fuzzy = await owner((c) => c.query(`select m.matched_text, o.name from app.stakeholder_assignment_organisations m join app.organisations o on o.id = m.organisation_id where o.workspace = 'og' and m.matched_text <> o.name`));
    expect(fuzzy.rowCount).toBe(0);
    // every issue's source IDs in the v1 register are linked (later refreshes never delete links; A01 removed upstream is flagged, not dropped)
    const wb = await readWorkbook(WORKBOOK, EXPECTED_HEADERS);
    const db = await owner((c) => c.query(`select i.code, string_agg(s.code, ',' order by s.code) as codes from app.issue_sources l
      join app.issues i on i.id = l.issue_id join app.sources s on s.id = l.source_id group by i.code`));
    const got = Object.fromEntries(db.rows.map((r) => [r.code, r.codes]));
    const removed = (id: unknown) => /^(05|17)(\.|$)/.test(String(id)); // removed issues (D41)
    for (const row of wb.sheets.get("Issue Register")!.rows) {
      if (removed(row.values["Issue ID"])) continue;
      const expected = splitList(String(row.values["Source IDs"])).sort().join(",");
      expect(got[String(row.values["Issue ID"])]).toBe(expected);
    }
    const pairs = wb.sheets.get("Sub Issues")!.rows.filter((r) => !removed(r.values["Sub-issue ID"]) && !["07.04", "15.02", "15.03", "19.04"].includes(String(r.values["Sub-issue ID"]))) /* legacy 07.04 removed with 07.03 (D43); legacy 15.02, 15.03, 19.04 (D49) */.reduce((a, r) => a + new Set(splitList(String(r.values["Source IDs (context)"]))).size, 0);
    const legacyLinks = await owner((c) => c.query(`select count(*)::int n from app.sub_issue_sources l join app.sub_issues s on s.id = l.sub_issue_id where s.taxonomy_version = 'v02'`));
    expect(legacyLinks.rows[0].n).toBe(pairs);
  });

  it("seeds records private/draft with provenance and the SOL-001 pilot without invented outcomes", async () => {
    const env = await owner((c) => c.query(`select distinct access_level, review_status, publication_state from app.records where source_row is not null`)); // workbook rows, both workspaces
    expect(env.rows).toEqual([{ access_level: "internal", review_status: "draft", publication_state: "not_proposed" }]);
    const prov = await owner((c) => c.query(`select r.source_sheet, r.source_row from app.issues i join app.records r on r.id = i.id where i.code = '03'`));
    expect(prov.rows[0]).toEqual({ source_sheet: "Issue Register", source_row: 4 }); // v04 sheet: header on row 1
    const p = await owner((c) => c.query(`select * from app.pilots where workspace = 'og'`));
    expect(p.rowCount).toBe(1);
    expect(p.rows[0]).toMatchObject({ results_status: "not_reported", regulatory_status: "validation_sought", environmental_effect: "unknown", maturity: "m3" });
    const decisions = Number((await owner((c) => c.query(`select count(*) from app.regulatory_decisions`))).rows[0].count);
    expect(decisions).toBe(0);
    const leads = await owner((c) => c.query(`select distinct record_kind, instrument_status from app.regulatory_precedents where workspace = 'og'`));
    expect(leads.rows).toEqual([{ record_kind: "research_lead", instrument_status: "not_verified" }]);
  });

  it("is idempotent and never overwrites later platform edits", async () => {
    const again = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    const changed = Object.values(again.perType).reduce((a, v) => a + v.inserted + v.updated + v.conflicts, 0);
    expect(changed).toBe(0);
    expect(await count("issues")).toBe(20); // the removed issues #05 and #17 are not brought back

    // a researcher edits #06; the import must keep the edit and report a conflict when the source differs
    await as(U.researcher, (db) => db.query(`update app.issues set next_test = 'Edited in platform' where code = '06'`));
    await owner((c) => c.query(`update app.records set import_hash = 'stale' where record_type = 'issues' and import_key = '06'`));
    const third = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(third.perType.issues.conflicts).toBe(1);
    expect(third.log.some((l) => l.code === "local_edit_preserved" && l.key === "06")).toBe(true);
    const v = await owner((c) => c.query(`select next_test from app.issues where code = '06'`));
    expect(v.rows[0].next_test).toBe("Edited in platform");
  });

  it("rejects values outside the controlled vocabularies (database-enforced)", async () => {
    await expect(as(U.researcher, (db) => db.query(`update app.issues set readiness = 'compliant' where code = '22'`))).rejects.toThrow(/not in vocabulary "readiness"/);
    await expect(as(U.researcher, (db) => db.query(`update app.sub_issues set evidence_quality = '{rumour}' where code = '22.01'`))).rejects.toThrow(/not in vocabulary "evidence_quality"/);
    await expect(as(U.researcher, (db) => db.query(`update app.sub_issues set full_test_code = 'Z9' where code = '22.01' and taxonomy_version = 'v03'`))).rejects.toThrow(/not in vocabulary "full_test"/);
  });

  it("keeps a batch log with checksum, restricted to the importing team", async () => {
    const b = await owner((c) => c.query(`select checksum from app.import_batches where mode = 'commit' limit 1`));
    expect(b.rows[0].checksum).toMatch(/^[0-9a-f]{64}$/);
    expect((await as(U.researcher, (db) => db.query(`select * from app.import_rows`))).rowCount).toBe(0);
    expect((await as(U.admin, (db) => db.query(`select * from app.import_batches`))).rowCount).toBeGreaterThan(0); // admin demo user also holds importer
  });
});
