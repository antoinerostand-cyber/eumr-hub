/** Readers group: read-only access to everything shared with the team, in both workspaces; no edits; restricted stays hidden. */
import { describe, expect, it } from "vitest";
import { withUser } from "../../src/lib/db";
import { listIssues } from "../../src/lib/queries";
import { listInstruments } from "../../src/lib/acts";
import { monthView } from "../../src/lib/monthly";
import { createRecord, insertRow } from "../../src/lib/records";
import { as, owner, uid, U } from "./helpers";

const inWs = async <T>(email: string, ws: string, fn: Parameters<typeof withUser<T>>[1]) => withUser(await uid(email), fn, { workspace: ws });

describe("Readers (read-only)", () => {
  it("reads both workspaces, the charts and the Commission acts", async () => {
    expect(await inWs(U.reader, "og", (db) => listIssues(db, {}))).toHaveLength(19);
    expect(await inWs(U.reader, "coal", (db) => listIssues(db, {}))).toHaveLength(18);
    expect((await inWs(U.reader, "og", (db) => monthView(db, "2026-11"))).assessed).toBe(51); // 61 − 6 questions of the removed issues #05 and #17 − 07.03 (D43) − former 15.02, 15.03, 19.03 (D49)
    expect((await as(U.reader, (db) => listInstruments(db))).length).toBe(5);
  });

  it("cannot edit or create content", async () => {
    const r = await as(U.reader, (db) => db.query(`update app.issues set title = 'x' where code = '03'`));
    expect(r.rowCount).toBe(0);
    await expect(as(U.reader, async (db) => {
      const id = await createRecord(db, "sources", "team");
      await insertRow(db, "sources", id, { code: "R999", title: "SYNTHETIC reader attempt", review_state: "to_confirm" });
    })).rejects.toThrow();
  });

  it("sees records shared with the team later, but never restricted ones", async () => {
    const [team, restricted] = await as(U.researcher, async (db) => {
      const a = await createRecord(db, "sources", "team");
      await insertRow(db, "sources", a, { code: "R950", title: "SYNTHETIC team source", review_state: "to_confirm" });
      const b = await createRecord(db, "sources", "restricted");
      await insertRow(db, "sources", b, { code: "R951", title: "SYNTHETIC restricted source", review_state: "to_confirm" });
      return [a, b];
    });
    const seen = await as(U.reader, (db) => db.query(`select code from app.sources where id = any($1::uuid[])`, [[team, restricted]]));
    expect(seen.rows.map((x) => x.code)).toEqual(["R950"]);
    const lvl = await owner((c) => c.query(`select p.level from app.record_permissions p join app.groups g on g.id = p.group_id where g.slug = 'readers' and p.record_id = $1`, [team]));
    expect(lvl.rows).toEqual([{ level: 1 }]);
  });
});
