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
import { restructure07 } from "../../scripts/restructure-07-2026-12";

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
    expect(p.rows).toHaveLength(55); // issues #05 and #17 removed (D41); 07.03 removed (D43); 15.03 removed (D53)
    expect(p.proposedLinks).toBe(45); // 51 + 5 from the OIES update − 9 links of the removed issues − 1 link of 07.03 (D43) − 3 of the former 15.02, 15.03, 19.03 + 2 of the new 15.02, 19.03 (D53)
  });

  it("computes resolve-by, latest start and margin from the November status", async () => {
    const p = await as(U.coordinator, (db) => backPlanning(db, "2026-11"));
    const r = (code: string) => p.rows.find((x) => x.code === code)!;
    // 07.01 (accreditation, renumbered D43) Open, Art. 28(5) due 31 Dec 2027 → resolve by 30 Jun 2027, 18 months needed → start by 31 Dec 2025: about 11 months late
    expect(r("07.01")).toMatchObject({ status: "open", needBy: "2027-06-30", remaining: 18, latestStart: "2025-12-31", margin: -11, category: "late" });
    expect(r("07.01").deadline).toMatchObject({ date: "2027-12-31", article: "Art. 28(5)", proposed: true });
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
    expect(items).toHaveLength(45);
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

describe("issue #07 restructure (D43)", () => {
  it("07.01 is accreditation, 07.02 verifier capacity, 07.03 is gone; #08 and #09 renamed; a re-import or a re-run changes nothing", async () => {
    const q = async () => (await owner((c) => c.query(`select s.code, s.title, r.import_key from app.sub_issues s join app.records r on r.id = s.id
      where s.workspace = 'og' and s.taxonomy_version = 'v03' and s.code like '07.%' order by s.code`))).rows;
    const before = await q();
    expect(before.map((x) => x.code)).toEqual(["07.01", "07.02"]);
    expect(before[0].title).toMatch(/ccredit/);
    expect(before.map((x) => x.import_key)).toEqual(["v03|07.01", "v03|07.02"]);
    expect((await owner((c) => c.query(`select count(*)::int n from app.sub_issues where workspace = 'og' and code in ('07.03','07.04') and taxonomy_version = (case when code = '07.03' then 'v03' else 'v02' end)`))).rows[0].n).toBe(0);
    const t = await owner((c) => c.query(`select code, title from app.issues where workspace = 'og' and code in ('08','09') order by code`));
    expect(t.rows.map((x) => x.title)).toEqual(["Certification of alternative MRV approaches", "Technical verification equivalence"]);
    const s = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(s.errors).toBe(0);
    expect(await q()).toEqual(before);
    const r = await restructure07(process.env.DATABASE_OWNER_URL!, true);
    expect(r.report.filter((l) => /^(removed|swapped|renamed|reviewed)/.test(l))).toHaveLength(0);
    expect(await q()).toEqual(before);
  });
});

describe("year plan (D44)", () => {
  it("cuts the November back-planning into steps to launch per quarter of 2027, and lists missing pilots", async () => {
    const { yearPlan, defaultYear } = await import("../../src/lib/yearPlan");
    expect(defaultYear("2026-11")).toBe(2027);
    expect(defaultYear("2027-03")).toBe(2027);
    const y = await as(U.coordinator, (db) => yearPlan(db, "2026-11", 2027));
    expect(y.quarters.map((q) => q.launches)).toEqual([15, 3, 12, 5]); // D53: 15.03 removed; 15.02 and 19.03 new (not assessed)
    const q1 = y.quarters[0].byKind;
    expect(q1.find((k) => k.kind === "find_solution")!.steps.map((s) => s.code)).toEqual(["07.01", "09.04", "15.02"]); // 15.02 new (D53)
    expect(q1.find((k) => k.kind === "validate")!.steps).toHaveLength(10); // 12 before D53 (former 15.02 and 19.03)
    // late questions start as early as possible (1 Jan 2027) and are flagged; on-time ones end on their resolve-by date
    const s0701 = y.steps.filter((s) => s.code === "07.01");
    expect(s0701.map((s) => [s.kind, s.start, s.late])).toEqual([["find_solution", "2027-01-01", false], ["validate", "2027-04-01", true], ["demonstrate", "2027-10-01", true]]);
    expect(y.missingPilots).toHaveLength(11); // 14 before D53: former 15.02 and 19.03 removed, 15.01 validated by a Commission act
    expect(y.toConfirm).toHaveLength(11); // 14 before D53
    // a question validated by a Commission act leaves the missing-pilot list
    await as(U.coordinator, (db) => db.query(`update app.sub_issues set validation_route = 'commission_act' where code = '10.01' and taxonomy_version = 'v03' and workspace = 'og'`));
    const y2 = await as(U.coordinator, (db) => yearPlan(db, "2026-11", 2027));
    expect(y2.missingPilots.map((s) => s.code)).not.toContain("10.01");
    expect(y2.steps.find((s) => s.code === "10.01" && s.kind === "validate")!.label).toBe("Obtain the Commission act");
    await as(U.coordinator, (db) => db.query(`update app.sub_issues set validation_route = 'to_confirm' where code = '10.01' and taxonomy_version = 'v03' and workspace = 'og'`));
  });
});

describe("month under review (D47)", () => {
  it("a draft month shows the latest earlier status of questions not yet reviewed, marked; reviewed counts stay honest", async () => {
    const { monthView, monthStory, latestBefore } = await import("../../src/lib/monthly");
    await as(U.coordinator, (db) => db.query(`insert into app.review_months(period, status, opened_by) values ('2027-06', 'draft', app.current_user_id()) on conflict do nothing`));
    const v = await as(U.coordinator, (db) => monthView(db, "2027-06"));
    const before = await as(U.coordinator, (db) => latestBefore(db, "2027-06"));
    expect(v.assessed).toBe(0);
    expect(v.carriedCount).toBe(v.rows.filter((r) => before.has(r.id)).length);
    expect(v.carriedCount).toBeGreaterThan(50);
    for (const r of v.rows.filter((x) => x.carried)) {
      expect(r.stage).toBe(before.get(r.id)!.readiness);
      expect(r.comparison).toBe("No review");
    }
    expect(v.stageCounts.X).toBe(v.total - v.carriedCount);
    expect(monthStory(v, (c) => c).map).toContain("0 of 55 questions reviewed so far");
    // a closed month never carries anything forward
    const nov = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    expect(nov.carriedCount).toBe(0);
  });
});
