/** December 2026 review with the OGMP 2.0 reconciliation guidance as first input (D42). Run on a spare month so the
 * synthetic December of the v04 suite is not affected; November must stay as it is. */
import { describe, expect, it } from "vitest";
import { reviewDecemberOgmp } from "../../scripts/review-2026-12-ogmp";
import { monthView } from "../../src/lib/monthly";
import { as, owner, U } from "./helpers";

const P = "2027-03";

describe("OGMP 2.0 reconciliation guidance review (D42)", () => {
  it("records sources, assesses SOL-002, proposes links and drafts the reviews without touching November", async () => {
    const before = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    const r = await reviewDecemberOgmp(process.env.DATABASE_OWNER_URL!, true, P);
    expect(r.report.filter((l) => l.startsWith("reviewed"))).toHaveLength(6);
    const src = await owner((c) => c.query(`select title, uri, is_public_source from app.sources where title like 'OGMP 2.0 %Guidance%' order by title`));
    expect(src.rows.map((x) => x.is_public_source)).toEqual([true, true]);
    const sol = (await owner((c) => c.query(`select maturity, regulatory_status, limitations from app.solutions where code = 'SOL-002'`))).rows[0];
    expect([sol.maturity, sol.regulatory_status]).toEqual(["m4", "non_binding_guidance"]);
    expect(sol.limitations).toMatch(/Art\. 12\(3\)/);
    const v = await as(U.coordinator, (db) => monthView(db, P));
    const st = (code: string) => v.rows.find((x) => x.code === code)!.stage;
    expect([st("06.03"), st("09.01"), st("09.04"), st("06.01"), st("06.02"), st("10.03")])
      .toEqual(["partially_resolved", "under_validation", "candidate_solutions", "under_validation", "partially_resolved", "candidate_solutions"]);
    expect(v.assessed).toBe(6);
    const month = await owner((c) => c.query(`select status from app.review_months where workspace = 'og' and period = $1`, [P]));
    expect(month.rows[0].status).toBe("draft");
    const after = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    expect(after.stageCounts).toEqual(before.stageCounts);
  });

  it("is idempotent and never overwrites a review already recorded", async () => {
    await owner((c) => c.query(`update app.observations o set movement_note = 'edited by a reviewer' from app.sub_issues s where s.id = o.sub_issue_id and s.code = '06.03' and o.period = $1`, [P]));
    const r = await reviewDecemberOgmp(process.env.DATABASE_OWNER_URL!, true, P);
    expect(r.report.filter((l) => l.startsWith("reviewed") || l.startsWith("created") || l.startsWith("assessed"))).toHaveLength(0);
    const note = await owner((c) => c.query(`select movement_note from app.observations o join app.sub_issues s on s.id = o.sub_issue_id where s.code = '06.03' and o.period = $1`, [P]));
    expect(note.rows[0].movement_note).toBe("edited by a reviewer");
  });
});
