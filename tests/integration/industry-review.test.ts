/** December 2026 industry review (D51): six sources, 16 Submitted links, December reviews. Run on a spare month so the
 * synthetic December of the v04 suite is not affected; November must stay as it is. */
import { describe, expect, it } from "vitest";
import { industryReview, MARKER } from "../../scripts/industry-2026-12";
import { monthView } from "../../src/lib/monthly";
import { as, owner, U } from "./helpers";

const P = "2027-04";
const RANK: Record<string, number> = { open: 1, candidate_solutions: 2, under_validation: 3, partially_resolved: 4, resolved: 5 };
const obs = async (code: string) => (await owner((c) => c.query(
  `select o.readiness, o.observed_milestone, o.source_ids from app.observations o join app.sub_issues s on s.id = o.sub_issue_id
    where s.code = $1 and s.workspace = 'og' and o.period = $2 and o.is_current`, [code, P]))).rows[0];

describe("December 2026 industry review (D51)", () => {
  it("adds six sources and 16 submitted links, raises 13.02 and 20.03 to at least Under validation, leaves November alone", async () => {
    const before = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    const r = await industryReview(process.env.DATABASE_OWNER_URL!, true, P);
    expect(r.report.filter((l) => l.startsWith("created source"))).toHaveLength(6);
    expect(r.report.join("\n")).toMatch(/links created: 16/);
    const st = await owner((c) => c.query(`select distinct review_status from app.records where import_key like 'ind2026|link|%'`));
    expect(st.rows.map((x) => x.review_status)).toEqual(["submitted"]);
    for (const code of ["13.02", "20.03"]) {
      const o = await obs(code);
      expect(RANK[o.readiness]).toBeGreaterThanOrEqual(RANK.under_validation);
      expect(o.observed_milestone).toContain(MARKER);
    }
    expect((await obs("20.03")).source_ids.split(" ")).toContain("R51");
    const after = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    expect(after.stageCounts).toEqual(before.stageCounts);
  });

  it("is idempotent, completes a review already recorded once and never lowers its status", async () => {
    await owner((c) => c.query(`update app.observations o set readiness = 'partially_resolved', observed_milestone = 'edited by a reviewer'
      from app.sub_issues s where s.id = o.sub_issue_id and s.code = '13.02' and s.workspace = 'og' and o.period = $1`, [P]));
    const r = await industryReview(process.env.DATABASE_OWNER_URL!, true, P);
    expect(r.report.filter((l) => /^(created|linked|reviewed)/.test(l))).toHaveLength(0);
    expect(r.report).toContain("completed December review of 13.02 (status partially_resolved kept)");
    const o = await obs("13.02");
    expect(o.readiness).toBe("partially_resolved");
    expect(o.observed_milestone.startsWith("edited by a reviewer\n")).toBe(true);
    const r3 = await industryReview(process.env.DATABASE_OWNER_URL!, true, P);
    expect(r3.report.filter((l) => /^(created|linked|reviewed|completed)/.test(l))).toHaveLength(0);
  });
});
