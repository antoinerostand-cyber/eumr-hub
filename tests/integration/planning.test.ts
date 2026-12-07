/** Back-planning: deadline links, default durations, margins, categories; proposals for deadlines; export. */
import { describe, expect, it } from "vitest";
import { seedQuestionDeadlines } from "../../scripts/seed-question-deadlines";
import { addMonths, backPlanning, monthsBetween, periodEnd, remainingMonths } from "../../src/lib/planning";
import { listProposals } from "../../src/lib/proposals";
import { switchWorkspace } from "../../src/lib/db";
import { as, owner, U } from "./helpers";
import { removeIssues } from "../../scripts/remove-issues-2026-12";
import { runImport } from "../../src/importer/apply";
import { WORKBOOK_V04 } from "../setup/testdb";

describe("back-planning", () => {
  it("date arithmetic and default durations", () => {
    expect(addMonths("2027-12-31", -6)).toBe("2027-06-30");
    expect(addMonths("2030-05-31", -6)).toBe("2029-11-30");
    expect(periodEnd("2026-11")).toBe("2026-11-30");
    expect(monthsBetween("2026-11-30", "2027-02-28")).toBe(3);
    expect(monthsBetween("2026-11-30", "2025-11-30")).toBe(-12);
    expect([remainingMonths("open"), remainingMonths("candidate_solutions"), remainingMonths("under_validation"), remainingMonths("partially_resolved"), remainingMonths("resolved"), remainingMonths("X")])
      .toEqual([18, 15, 9, 3, 0, 18]);
  });

  it("links every oil & gas question except those whose obligations the amendment does not date", async () => {
    const p = await as(U.coordinator, (db) => backPlanning(db, "2026-11"));
    const none = p.rows.filter((r) => r.category === "no_deadline").map((r) => r.code).sort();
    expect(none).toEqual(["11.01", "11.02", "11.03", "12.01", "12.02", "12.03", "13.01", "13.02", "13.03", "22.01", "22.03", "22.04"]);
    expect(p.rows).toHaveLength(57); // issues #05 and #17 removed (D41)
    expect(p.proposedLinks).toBe(47); // 51 + 5 from the OIES update − 9 links of the removed issues
  });

  it("computes resolve-by, latest start and margin from the November status", async () => {
    const p = await as(U.coordinator, (db) => backPlanning(db, "2026-11"));
    const r = (code: string) => p.rows.find((x) => x.code === code)!;
    // 07.02 Open, Art. 28(5) due 31 Dec 2027 → resolve by 30 Jun 2027, 18 months needed → start by 31 Dec 2025: about 11 months late
    expect(r("07.02")).toMatchObject({ status: "open", needBy: "2027-06-30", remaining: 18, latestStart: "2025-12-31", margin: -11, category: "late" });
    expect(r("07.02").deadline).toMatchObject({ date: "2027-12-31", article: "Art. 28(5)", proposed: true });
    // the earliest linked deadline drives the plan: 10.01 → intensity-methodology delegated act (5 Aug 2027), not Art. 29(1)
    expect(r("10.01").deadline).toMatchObject({ date: "2027-08-05", article: "Art. 29(4)", others: 1 });
    expect(r("10.01").needBy).toBe("2027-02-05");
    // categories follow the margin
    for (const x of p.rows.filter((x) => x.margin !== null && x.category !== "resolved")) {
      expect(x.category).toBe(x.margin! < 0 ? "late" : x.margin! < 3 ? "critical" : "on_track");
    }
    // sorted: late first, by margin
    const late = p.rows.filter((x) => x.category === "late").map((x) => x.margin!);
    expect(late).toEqual([...late].sort((a, b) => a - b));
  });

  it("coal questions are planned in the coal workspace", async () => {
    const p = await as(U.coordinator, async (db) => { await switchWorkspace(db, "coal"); return backPlanning(db, "2026-11"); });
    expect(p.rows).toHaveLength(54);
    expect(p.rows.filter((r) => r.deadline).length).toBe(34); // C13.01 already had Art. 28(1); the Annex IX report is now its earliest deadline
    const r = (code: string) => p.rows.find((x) => x.code === code)!;
    expect(r("C13.01").deadline).toMatchObject({ date: "2027-05-31", article: "Art. 27(1)" });
    expect(r("C15.01").deadline).toMatchObject({ date: "2027-08-05", article: "Art. 29(4)" });
  });

  it("deadline links are proposals: validated or removed on the proposals screen, not re-proposed after removal", async () => {
    const items = (await as(U.coordinator, (db) => listProposals(db, "og"))).items.filter((i) => i.kind === "deadline_link");
    expect(items).toHaveLength(47);
    const one = items.find((i) => i.questionCode === "16.03")!;
    await owner((c) => c.query("delete from app.question_deadlines where id = $1", [one.ids[0]]));
    const r = await seedQuestionDeadlines(process.env.DATABASE_OWNER_URL!, true);
    expect(r.report[0]).toMatch(/created: 0;/);
    const p = await as(U.coordinator, (db) => backPlanning(db, "2026-11"));
    expect(p.rows.find((x) => x.code === "16.03")!.category).toBe("no_deadline");
  });

  it("is invisible to an account without access", async () => {
    const p = await as(U.contributorB, (db) => backPlanning(db, "2026-11"));
    expect(p.rows.every((r) => r.deadline === null)).toBe(true);
  });
});

describe("removed issues (#05 and #17, D41)", () => {
  it("are gone with their questions and links, recorded with the questions that take over, and not brought back by an import", async () => {
    const left = await owner((c) => c.query(`select
      (select count(*)::int from app.issues where workspace = 'og' and code in ('05','17')) issues,
      (select count(*)::int from app.sub_issues where workspace = 'og' and code ~ '^(05|17)\\.') questions,
      (select count(*)::int from app.organisations where workspace = 'og' and issue_ids_raw ~ '(^|,)\\s*(05|17)\\s*(,|$)') orgs`));
    expect(left.rows[0]).toEqual({ issues: 0, questions: 0, orgs: 0 });
    const rec = await owner((c) => c.query(`select code, covered_by from app.removed_issues order by code`));
    expect(rec.rows.map((r) => r.code)).toEqual(["05", "17"]);
    const s = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(s.errors).toBe(0);
    expect(s.log.some((l) => l.code === "removed_issue_skipped")).toBe(true);
    expect((await owner((c) => c.query(`select count(*)::int n from app.issues where workspace = 'og' and code in ('05','17')`))).rows[0].n).toBe(0);
  });

  it("the questions that take over carry the owner-approved wording once", async () => {
    const r = await removeIssues(process.env.DATABASE_OWNER_URL!, true);
    expect(r.report.filter((l) => l.startsWith("added"))).toHaveLength(0);
    const q = await owner((c) => c.query(`select code, success_criterion from app.sub_issues where code in ('01.02','02.02','10.01','13.02') and taxonomy_version = 'v03' order by code`));
    expect(q.rows.map((x) => [x.code, /\(formerly (05|17)\./.test(x.success_criterion)])).toEqual([["01.02", true], ["02.02", true], ["10.01", true], ["13.02", true]]);
  });
});
