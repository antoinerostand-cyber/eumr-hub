/**
 * The platform is the source of record; the Excel export is a v04-format copy that re-imports unchanged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runImport } from "../../src/importer/apply";
import { readWorkbook } from "../../src/importer/read";
import { EXPECTED_HEADERS } from "../../src/importer/plan";
import { buildRegisterSheets, registerWorkbook } from "../../src/lib/exportRegister";
import { createRecord, insertRow } from "../../src/lib/records";
import { WORKBOOK_V04 } from "../setup/testdb";
import { as, owner, U } from "./helpers";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eumr-export-"));

async function exportAsOwner(file: string) {
  const sheets = await owner((c) => buildRegisterSheets(c as never));
  fs.writeFileSync(file, await registerWorkbook(sheets));
  return sheets;
}
const totals = (s: Awaited<ReturnType<typeof runImport>>) =>
  Object.values(s.perType).reduce((a, v) => ({ inserted: a.inserted + v.inserted, updated: a.updated + v.updated, conflicts: a.conflicts + v.conflicts }), { inserted: 0, updated: 0, conflicts: 0 });

describe("register export (v04 format)", () => {
  it("uses the v04 sheet names and headers, and keeps codes as text", async () => {
    const file = path.join(tmp, "a.xlsx");
    await exportAsOwner(file);
    const orig = await readWorkbook(WORKBOOK_V04, EXPECTED_HEADERS, []);
    const out = await readWorkbook(file, EXPECTED_HEADERS, []);
    for (const name of ["Monthly History", "Monthly Guide", "Sub Issues", "Status Key", "Review Crosswalk", "Issue Register", "Stakeholder Roles", "Organisations", "Solutions and Pilots", "Sources", "Baseline Sub Issues"]) {
      const o = orig.sheets.get(name)!, e = out.sheets.get(name)!;
      expect(e, name).toBeTruthy();
      expect(e.headers.slice(0, o.headers.length), name).toEqual(o.headers); // same columns, same order (extra columns only appended)
    }
    const issues = out.sheets.get("Issue Register")!.rows.map((r) => r.values["Issue ID"]);
    expect(issues[0]).toBe("01");
    expect(out.sheets.get("Sub Issues")!.rows).toHaveLength(60); // 55 active + 5 marked "Retired — moved to the Coal workspace" (#05 and #17 removed, D41; 07.03 removed, D43; 15.03 removed, D53)
    expect(out.sheets.get("Sub Issues")!.rows.filter((r) => String(r.values["Status"]).startsWith("Retired"))).toHaveLength(5);
    expect(out.sheets.get("Baseline Sub Issues")!.rows).toHaveLength(59); // legacy 15.02, 15.03, 19.04 removed (D53)
    const nov = out.sheets.get("Monthly History")!.rows.filter((r) => String(r.values["Period key (YYYY-MM|ID)"]).startsWith("2026-11|"));
    expect(nov).toHaveLength(56); // 66 − 6 questions of the removed issues − 07.03 − former 15.02, 15.03, 19.03 (D53)
    expect(out.sheets.get("Status Key")!.rows.map((r) => r.values["Code"])).toContain("NA");
  });

  it("re-importing an export after platform edits changes nothing; the old workbook cannot overwrite them", async () => {
    // platform edits: an edited issue title and a new source created in the app (no import key)
    await as(U.coordinator, async (db) => {
      await db.query("update app.issues set title = title || ' (edited in platform)' where code = '03'");
      const id = await createRecord(db, "sources", "team");
      await insertRow(db, "sources", id, { code: "R900", title: "SYNTHETIC source created in the platform", uri: "https://example.org/r900", is_public_source: true, review_state: "to_confirm" });
    });
    const file = path.join(tmp, "b.xlsx");
    await exportAsOwner(file);
    const re = await runImport({ file, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(re.errors).toBe(0);
    expect(totals(re)).toEqual({ inserted: 0, updated: 0, conflicts: 0 });
    // a second round trip is equally silent
    const again = await runImport({ file, commit: false, connectionString: process.env.DATABASE_OWNER_URL! });
    expect(totals(again)).toEqual({ inserted: 0, updated: 0, conflicts: 0 });

    // the platform version wins over the original workbook
    const old = await runImport({ file: WORKBOOK_V04, commit: false, connectionString: process.env.DATABASE_OWNER_URL! });
    expect(old.errors).toBe(0); // the workbook itself has not changed since it was imported: nothing to apply
    const title = await owner((c) => c.query("select title from app.issues where code = '03'"));
    expect(title.rows[0].title).toMatch(/edited in platform/);
    const r900 = await owner((c) => c.query("select count(*)::int n from app.sources where code = 'R900'"));
    expect(r900.rows[0].n).toBe(1);
  });

  it("exports only what the account may read", async () => {
    const sheets = await as(U.contributorB, (db) => buildRegisterSheets(db as never, { exportedBy: U.contributorB }));
    for (const s of sheets.filter((x) => !["Export Info", "Monthly Guide", "Status Key"].includes(x.name))) expect(s.rows, s.name).toHaveLength(0);
    const team = await as(U.researcher, (db) => buildRegisterSheets(db as never));
    expect(team.find((s) => s.name === "Issue Register")!.rows).toHaveLength(20);
  });
});
