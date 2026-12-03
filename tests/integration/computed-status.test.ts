/** Status computed from linked records, proposed links (to validate), and re-run idempotency. */
import { describe, expect, it } from "vitest";
import { seedQuestionLinks } from "../../scripts/seed-question-links";
import { computedOf, computedStatuses } from "../../src/lib/computedStatus";
import { withUser } from "../../src/lib/db";
import { owner, uid, U } from "./helpers";

const inWs = async <T>(email: string, ws: string, fn: Parameters<typeof withUser<T>>[1]) => withUser(await uid(email), fn, { workspace: ws });
const q = (code: string) => owner(async (c) => (await c.query(`select id from app.sub_issues where code = $1 and taxonomy_version = 'v03' and active`, [code])).rows[0].id as string);

describe("status computed from linked records", () => {
  it("follows the rules: solution → candidate, pilot/test → under validation, demonstrated result → partially resolved, none → open", async () => {
    const m = await inWs(U.researcher, "og", (db) => computedStatuses(db));
    expect(computedOf(m, await q("09.01")).status).toBe("candidate_solutions"); // SOL-002 / SOL-004
    expect(computedOf(m, await q("01.01")).status).toBe("under_validation");    // PIL-001 + test evidence
    expect(computedOf(m, await q("06.02")).status).toBe("partially_resolved");  // demonstrated result
    expect(computedOf(m, await q("04.03")).status).toBe("open");                // nothing linked
    expect(computedOf(m, await q("01.01")).basis.map((b) => b.kind)).toEqual(expect.arrayContaining(["solution", "pilot", "evidence"]));
    const coal = await inWs(U.researcher, "coal", (db) => computedStatuses(db));
    expect(computedOf(coal, await q("C16.01")).status).toBe("partially_resolved");
  });

  it("marks every proposed link as submitted for review, and a second run creates nothing", async () => {
    const pending = await owner((c) => c.query(`select distinct review_status from app.records where import_key like 'links|%'`));
    expect(pending.rows).toEqual([{ review_status: "submitted" }]);
    const r = await seedQuestionLinks(process.env.DATABASE_OWNER_URL!, true);
    expect(r.unresolved).toEqual([]);
    expect(r.report[0]).toMatch(/created: 0; pilot → question links: 0; evidence items from November reviews: 0/);
  });

  it("evidence copies the owner's November review text (nothing invented)", async () => {
    const e = await owner((c) => c.query(`select e.claim, o.observed_milestone from app.evidence_items e join app.evidence_links l on l.evidence_id = e.id
      join app.observations o on o.sub_issue_id = l.sub_issue_id and o.period = '2026-11' and o.is_current where e.evidence_kind <> 'other'`));
    expect(e.rowCount).toBeGreaterThan(20);
    expect(e.rows.every((x) => x.claim === x.observed_milestone)).toBe(true);
  });

  it("after the proposed links, no November status is higher than its records support", async () => {
    for (const ws of ["og", "coal"]) {
      const m = await inWs(U.researcher, ws, (db) => computedStatuses(db));
      const obs = await owner((c) => c.query(`select o.sub_issue_id, o.readiness from app.observations o join app.sub_issues s on s.id = o.sub_issue_id
        where o.period = '2026-11' and o.is_current and s.active and s.workspace = $1 and o.readiness is not null`, [ws]));
      const rank: Record<string, number> = { open: 1, candidate_solutions: 2, under_validation: 3, partially_resolved: 4, resolved: 5 };
      const lower = obs.rows.filter((o) => rank[computedOf(m, o.sub_issue_id).status] < rank[o.readiness]);
      expect(lower, ws).toHaveLength(0);
    }
  });

  it("only counts records the viewer may read", async () => {
    const m = await inWs(U.contributorB, "og", (db) => computedStatuses(db));
    expect(m.size).toBe(0);
  });
});

describe("validation of proposals", () => {
  it("lists pending proposals by question and lets a coordinator approve or remove them", async () => {
    const { listProposals } = await import("../../src/lib/proposals");
    const p = await inWs(U.coordinator, "og", (db) => listProposals(db, "og"));
    expect(p.newSolutions.length).toBe(8);
    const forQ = p.items.filter((i) => i.questionCode === "07.02");
    expect(forQ.map((i) => i.code)).toContain("SOL-004");
    // approve one link: it leaves the pending list
    const link = forQ.find((i) => i.code === "SOL-004")!;
    await inWs(U.coordinator, "og", (db) => db.query(`update app.records set review_status = 'approved_workspace' where id = any($1::uuid[]) and app.can_edit(id)`, [link.ids]));
    const after = await inWs(U.coordinator, "og", (db) => listProposals(db, "og"));
    expect(after.items.some((i) => i.ids.join() === link.ids.join())).toBe(false);
    // a reader sees nothing to decide on (cannot edit)
    const r = await inWs(U.reader, "og", (db) => db.query(`update app.records set review_status = 'approved_workspace' where id = any($1::uuid[]) and app.can_edit(id)`, [after.items[0].ids]));
    expect(r.rowCount).toBe(0);
  });

  it("removing evidence archives it and the computed status no longer counts it", async () => {
    const { listProposals } = await import("../../src/lib/proposals");
    const p = await inWs(U.coordinator, "og", (db) => listProposals(db, "og"));
    const ev = p.items.find((i) => i.kind === "evidence" && i.questionCode === "06.02")!;
    await inWs(U.coordinator, "og", async (db) => {
      await db.query("delete from app.evidence_links where evidence_id = $1", [ev.ids[0]]);
      await db.query("update app.records set archived = true, review_status = 'rejected' where id = $1 and app.can_edit(id)", [ev.ids[0]]);
    });
    const m = await inWs(U.researcher, "og", (db) => computedStatuses(db));
    expect(computedOf(m, await q("06.02")).status).toBe("candidate_solutions"); // SOL-002 still linked
  });
});
