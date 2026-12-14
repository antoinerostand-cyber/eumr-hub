/** December 2026 sources (D48): procedure documents, Pokrok, FFRP, Esders, Commission meetings, OIES links.
 * Adds sources and Submitted links only; statuses must not move. */
import { describe, expect, it } from "vitest";
import { decemberSources } from "../../scripts/sources-2026-12-december";
import { monthView } from "../../src/lib/monthly";
import { as, owner, U } from "./helpers";

describe("December 2026 sources (D48, D49)", () => {
  it("adds sources, 17 submitted links and 2 IA-002 events, idempotently, with no status change", async () => {
    // already applied once by the test database setup; re-running must change nothing
    const before = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    const count = async () => (await owner((c) => c.query(
      `select (select count(*) from app.records where import_key like 'dec2026|source|%')::int as s,
              (select count(*) from app.records where import_key like 'dec2026|link|%')::int as l,
              (select count(*) from app.records where import_key like 'dec2026|event|%')::int as e`))).rows[0];
    const first = await count();
    expect(first.l).toBe(17); // 14 (D48) + 3 ExxonMobil R51 (D49)
    expect(first.e).toBe(2);
    const r2 = await decemberSources(process.env.DATABASE_OWNER_URL!, true);
    expect(await count()).toEqual(first);
    expect(r2.report.join("\n")).toMatch(/links created: 0/);
    const links = await owner((c) => c.query(
      `select q.code from app.sub_issue_sources l join app.sub_issues q on q.id = l.sub_issue_id join app.sources s on s.id = l.source_id
       where s.uri like '%Postponing-EU-Methane%' and q.workspace = 'og' order by q.code`));
    expect(links.rows.map((x) => x.code)).toEqual(["02.03", "06.02", "07.01", "07.02", "09.01", "10.03", "11.02", "15.01"]); // 06.02, 10.03, 11.02 since D40
    const r51 = await owner((c) => c.query(
      `select q.code from app.sub_issue_sources l join app.sub_issues q on q.id = l.sub_issue_id join app.sources s on s.id = l.source_id
       where s.code = 'R51' and s.workspace = 'og' order by q.code`));
    expect(r51.rows.map((x) => x.code)).toEqual(["09.01", "11.02", "13.01"]);
    const pending = await owner((c) => c.query(`select distinct review_status from app.records where import_key like 'dec2026|link|%'`));
    expect(pending.rows.map((x) => x.review_status)).toEqual(["submitted"]);
    const after = await as(U.coordinator, (db) => monthView(db, "2026-11"));
    expect(after.stageCounts).toEqual(before.stageCounts);
  });
});
