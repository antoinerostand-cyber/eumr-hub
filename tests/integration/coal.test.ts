/**
 * Coal workspace: separate taxonomy, actors, sources and monthly reviews; same features as oil & gas.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withUser, type Db } from "../../src/lib/db";
import { monthView } from "../../src/lib/monthly";
import { listIssues, listSources, search } from "../../src/lib/queries";
import { runImport } from "../../src/importer/apply";
import { parseCoalIssueIds } from "../../src/importer/plan_coal";
import { buildRegisterSheets, registerWorkbook } from "../../src/lib/exportRegister";
import { createRecord, insertRow } from "../../src/lib/records";
import { WORKBOOK_COAL } from "../setup/testdb";
import { owner, uid, U } from "./helpers";

const inWs = async <T>(email: string, ws: string, fn: (db: Db) => Promise<T>) => withUser(await uid(email), fn, { workspace: ws });
const NOV = "2026-11";

describe("coal workspace", () => {
  it("imports 18 issues and 54 questions, three per issue, with coal IDs", async () => {
    const r = await owner((c) => c.query(`select i.code, count(*)::int n from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
      where s.workspace = 'coal' and s.taxonomy_version = 'v03' group by 1 order by 1`));
    expect(r.rows.map((x) => x.code)).toEqual(Array.from({ length: 18 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`));
    expect(r.rows.every((x) => x.n === 3)).toBe(true);
    const counts = await owner((c) => c.query(`select (select count(*) from app.organisations where workspace = 'coal')::int o, (select count(*) from app.sources s join app.records r on r.id = s.id where s.workspace = 'coal' and r.import_key not like 'dec2026|%')::int s,
      (select count(*) from app.solutions s join app.records r on r.id = s.id where s.workspace = 'coal' and r.source_row is not null)::int sol, (select count(*) from app.regulatory_precedents where workspace = 'coal')::int reg,
      (select count(*) from app.stakeholder_assignments a join app.issues i on i.id = a.issue_id where i.workspace = 'coal')::int roles`));
    expect(counts.rows[0]).toEqual({ o: 41, s: 39, sol: 10, reg: 19, roles: 164 });
  });

  it("reproduces the coal November baseline in its own month view (workbook G 1 · D 16 · S 25 · P 1 · U 11)", async () => {
    const v = await inWs(U.coordinator, "coal", (db) => monthView(db, NOV));
    expect(v.total).toBe(54);
    const raw = await owner((c) => c.query(`select impl_code, count(*)::int n from app.observations where workspace = 'coal' and period = '2026-11' group by 1`));
    expect(Object.fromEntries(raw.rows.map((x) => [x.impl_code, x.n]))).toEqual({ G: 1, D: 16, S: 25, P: 1, U: 11 });
    expect(v.stageCounts).toEqual({ open: 1, candidate_solutions: 41, under_validation: 6, partially_resolved: 6, resolved: 0, X: 0 });
    expect(v.rows.every((r) => r.code.startsWith("C"))).toBe(true);
    expect(v.comparisons["First observation"]).toBe(54);
  });

  it("keeps the two workspaces apart in lists, search and month views", async () => {
    const og = await inWs(U.researcher, "og", (db) => listIssues(db, {}));
    const coal = await inWs(U.researcher, "coal", (db) => listIssues(db, {}));
    expect(og).toHaveLength(19);
    expect(og.some((i) => i.code.startsWith("C") || i.code === "21")).toBe(false);
    expect(coal).toHaveLength(18);
    expect((await inWs(U.researcher, "coal", (db) => listSources(db, {}))).map((s) => s.code)).toContain("PKW");
    expect((await inWs(U.researcher, "og", (db) => listSources(db, {}))).map((s) => s.code)).not.toContain("PKW");
    expect((await inWs(U.researcher, "og", (db) => search(db, "Pniówek"))).length).toBe(0);
    const ogMonth = await inWs(U.coordinator, "og", (db) => monthView(db, NOV));
    expect(ogMonth.rows.some((r) => r.code.startsWith("C"))).toBe(false);
  });

  it("keeps the coal wording of the verdicts and the French summary as workspace notes", async () => {
    const w = await owner((c) => c.query(`select verdict_notes, briefing from app.workspaces where key = 'coal'`));
    expect(w.rows[0].verdict_notes.verdicts.T3).toMatch(/coal question/);
    expect(w.rows[0].briefing.length).toBeGreaterThan(5);
  });

  it("parses coal issue lists and ranges", () => {
    const all = Array.from({ length: 18 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
    expect(parseCoalIssueIds("C01–C03, C16", all).ids).toEqual(["C01", "C02", "C03", "C16"]);
    expect(parseCoalIssueIds("C02 C16", all).ids).toEqual(["C02", "C16"]);
    expect(parseCoalIssueIds("C99", all).unknown).toEqual(["C99"]);
  });

  it("re-importing the coal register, or a coal export, changes nothing", async () => {
    const again = await runImport({ file: WORKBOOK_COAL, commit: false, connectionString: process.env.DATABASE_OWNER_URL! });
    const tot = (s: typeof again) => Object.values(s.perType).reduce((a, v) => a + v.inserted + v.updated + v.conflicts, 0);
    expect(again.errors).toBe(0);
    expect(tot(again)).toBe(0);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "eumr-coal-")), "coal.xlsx");
    fs.writeFileSync(file, await registerWorkbook(await owner((c) => buildRegisterSheets(c as never, { workspace: "coal" }))));
    const re = await runImport({ file, commit: false, connectionString: process.env.DATABASE_OWNER_URL! });
    expect(re.errors).toBe(0);
    expect(tot(re)).toBe(0);
  });

  it("review months are independent per workspace; a question moved to coal no longer takes oil & gas reviews", async () => {
    await inWs(U.coordinator, "coal", (db) => db.query(`insert into app.review_months(workspace, period, status, opened_by) values (app.current_ws(), '2027-02', 'draft', app.current_user_id())`));
    const og = await owner((c) => c.query(`select count(*)::int n from app.review_months where workspace = 'og' and period = '2027-02'`));
    expect(og.rows[0].n).toBe(0);
    // a coal review lands in the coal month
    await inWs(U.reviewer, "coal", async (db) => {
      const q = (await db.query(`select id from app.sub_issues where code = 'C02.01'`)).rows[0].id;
      const id = await createRecord(db, "observations", "team");
      await insertRow(db, "observations", id, { period: "2027-02", sub_issue_id: q, impl_code: "U", setting: "SYNTHETIC coal test", full_test_code: "A2", change_kind: "no_new_evidence" });
    });
    const v = await inWs(U.coordinator, "coal", (db) => monthView(db, "2027-02"));
    expect(v.assessed).toBe(1);
    // retired oil & gas question 21.01 refuses a new review
    await owner((c) => c.query(`insert into app.review_months(workspace, period, status) values ('og', '2027-02', 'draft') on conflict do nothing`));
    await expect(inWs(U.reviewer, "og", async (db) => {
      const q = (await db.query(`select id from app.sub_issues where code = '21.01' and taxonomy_version = 'v03'`)).rows[0].id;
      const id = await createRecord(db, "observations", "team");
      await insertRow(db, "observations", id, { period: "2027-02", sub_issue_id: q, impl_code: "U", full_test_code: "A2", change_kind: "no_new_evidence" });
    })).rejects.toThrow(/retired/);
  });

  it("new coal issues get coal codes", async () => {
    const code = await inWs(U.coordinator, "coal", async (db) => (await db.query(`select app.next_issue_code(app.current_ws()) as c`)).rows[0].c);
    expect(code).toBe("C19");
  });
});
