/** December 2026 sources (D48): procedure documents, Pokrok, FFRP, Esders, Commission meetings, OIES links.
 * Adds sources and Submitted links only; statuses must not move. */
import { describe, expect, it } from "vitest";
import { decemberSources } from "../../scripts/sources-2026-12-december";
import { monthView } from "../../src/lib/monthly";
import { listProposals, removeProposalRecord } from "../../src/lib/proposals";
import { withUser } from "../../src/lib/db";
import { as, owner, uid, U } from "./helpers";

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

  it("lists the source links on the proposals screen; removing one rejects it and a re-run does not bring it back", async () => {
    const og = async <T>(fn: Parameters<typeof withUser<T>>[1]) => withUser(await uid(U.coordinator), fn, { workspace: "og" });
    const p = await og((db) => listProposals(db, "og"));
    const src = p.items.filter((i) => i.kind === "source_link");
    expect(src.filter((i) => i.code === "R51").map((i) => i.questionCode).sort()).toEqual(["09.01", "11.02", "13.01"]);
    const ffrp = src.find((i) => i.questionCode === "15.01" && i.code === "R43" && i.href.startsWith("/evidence/sources/"))!;
    expect(ffrp).toBeDefined();
    expect(await og((db) => removeProposalRecord(db, "source_link", ffrp.ids[0]))).toBe(1);
    const status = async () => (await owner((c) => c.query(
      `select r.review_status, r.archived, (select count(*)::int from app.sub_issue_sources where id = r.id) as n from app.records r where r.id = $1`, [ffrp.ids[0]]))).rows[0];
    expect(await status()).toEqual({ review_status: "rejected", archived: true, n: 0 });
    await decemberSources(process.env.DATABASE_OWNER_URL!, true);
    expect(await status()).toEqual({ review_status: "rejected", archived: true, n: 0 });
    const after = await og((db) => listProposals(db, "og"));
    expect(after.items.some((i) => i.ids[0] === ffrp.ids[0])).toBe(false);
    // a reader cannot remove
    const r51 = src.find((i) => i.code === "R51")!;
    expect(await withUser(await uid(U.reader), (db) => removeProposalRecord(db, "source_link", r51.ids[0]), { workspace: "og" })).toBe(0);
  });
});
