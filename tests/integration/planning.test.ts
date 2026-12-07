/** Back-planning: deadline links, default durations, margins, categories; proposals for deadlines; export. */
import { describe, expect, it } from "vitest";
import { seedQuestionDeadlines } from "../../scripts/seed-question-deadlines";
import { addMonths, backPlanning, monthsBetween, periodEnd, remainingMonths } from "../../src/lib/planning";
import { listProposals } from "../../src/lib/proposals";
import { switchWorkspace } from "../../src/lib/db";
import { as, owner, U } from "./helpers";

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
    expect(p.rows).toHaveLength(63);
    expect(p.proposedLinks).toBe(56); // 51 + 5 from the OIES update
  });

  it("computes resolve-by, latest start and margin from the November status", async () => {
    const p = await as(U.coordinator, (db) => backPlanning(db, "2026-11"));
    const r = (code: string) => p.rows.find((x) => x.code === code)!;
    // 07.02 Open, Art. 28(5) due 31 Dec 2027 → resolve by 30 Jun 2027, 18 months needed → start by 31 Dec 2025: about 11 months late
    expect(r("07.02")).toMatchObject({ status: "open", needBy: "2027-06-30", remaining: 18, latestStart: "2025-12-31", margin: -11, category: "late" });
    expect(r("07.02").deadline).toMatchObject({ date: "2027-12-31", article: "Art. 28(5)", proposed: true });
    // the earliest linked deadline drives the plan: 05.01 → intensity-methodology delegated act (5 Aug 2027), not Art. 29(1)
    expect(r("05.01").deadline).toMatchObject({ date: "2027-08-05", article: "Art. 29(4)", others: 1 });
    expect(r("05.01").needBy).toBe("2027-02-05");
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
    expect(items).toHaveLength(56);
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
