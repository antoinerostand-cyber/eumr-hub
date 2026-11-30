/**
 * Permission test matrix (brief §9). All fixtures here are SYNTHETIC and created through the
 * application role exactly as the web app does. These tests are release blockers.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { createRecord, insertRow } from "../../src/lib/records";
import { dashboard, getIssue, issueDetail, listEvidence, listIssues, search } from "../../src/lib/queries";
import { buildReport } from "../../src/lib/reports";
import { as, owner, uid, U } from "./helpers";

const TOKEN = "zebrafixture"; // unique search token in synthetic restricted content
let F1 = ""; // restricted evidence owned by contributor A (+ restricted document)
let F2 = ""; // restricted evidence owned by researcher, linked to issue 03 via a restricted link
let F2link = "";
let F3 = ""; // team-shared evidence (internal) for contrast
let issue03 = "";
let groupId = "";

beforeAll(async () => {
  F1 = await as(U.contributorA, async (db) => {
    const id = await createRecord(db, "evidence_items", "restricted");
    await insertRow(db, "evidence_items", id, { code: "EV-9001", claim: `SYNTHETIC ${TOKEN} commercially sensitive observation A` });
    const doc = await createRecord(db, "documents", "restricted");
    await insertRow(db, "documents", doc, { storage_key: "private/synthetic-1", file_name: `${TOKEN}-dossier.pdf`, sha256: "0".repeat(64), mime_type: "application/pdf", size_bytes: 10 });
    return id;
  });
  ({ F2, F2link, issue03 } = await as(U.researcher, async (db) => {
    const issue = await getIssue(db, "03");
    const id = await createRecord(db, "evidence_items", "restricted");
    await insertRow(db, "evidence_items", id, { code: "EV-9002", claim: `SYNTHETIC ${TOKEN} restricted bilateral observation on #03` });
    const link = await createRecord(db, "evidence_links", "restricted");
    await insertRow(db, "evidence_links", link, { evidence_id: id, issue_id: issue.id, stance: "supports" });
    return { F2: id, F2link: link, issue03: issue.id };
  }));
  F3 = await as(U.researcher, async (db) => {
    const id = await createRecord(db, "evidence_items", "team");
    await insertRow(db, "evidence_items", id, { code: "EV-9003", claim: "SYNTHETIC team-visible observation" });
    return id;
  });
  groupId = await owner(async (c) => (await c.query(`insert into app.groups(slug, name, kind) values ('synthetic-community','Synthetic community','community') returning id`)).rows[0].id);
});

const readEvidence = (email: string | null, id: string) => as(email, async (db) => (await db.query("select code, claim from app.evidence_items where id = $1", [id])).rowCount);

describe("direct access by ID (guessed UUID)", () => {
  const cases: [string, keyof typeof U | null, "F1" | "F2" | "F3", number][] = [
    ["anonymous", null, "F1", 0], ["anonymous", null, "F2", 0], ["anonymous", null, "F3", 0],
    ["owner contributor A", "contributorA", "F1", 1],
    ["unrelated contributor B", "contributorB", "F1", 0],
    ["same-organisation colleague", "colleagueA", "F1", 0],
    ["coordinator", "coordinator", "F1", 0],
    ["reviewer", "reviewer", "F1", 0],
    ["publisher", "publisherA", "F1", 0],
    ["technical admin", "admin", "F1", 0],
    ["owner researcher", "researcher", "F2", 1],
    ["coordinator (same team)", "coordinator", "F2", 0],
    ["reviewer (same team)", "reviewer", "F2", 0],
    ["admin", "admin", "F2", 0],
    ["coordinator", "coordinator", "F3", 1],
    ["contributor B (not in team)", "contributorB", "F3", 0],
    ["admin (not in team)", "admin", "F3", 0],
  ];
  it.each(cases)("%s → %s %s sees %i", async (_n, who, fx, expected) => {
    const id = { F1, F2, F3 }[fx];
    expect(await readEvidence(who ? U[who] : null, id)).toBe(expected);
  });

  it("envelope, revisions and audit metadata are equally hidden", async () => {
    for (const who of [U.coordinator, U.admin, U.contributorB]) {
      expect((await as(who, (db) => db.query("select * from app.records where id = any($1)", [[F1, F2]]))).rowCount).toBe(0);
      expect((await as(who, (db) => db.query("select * from app.audit_events where record_id = any($1)", [[F1, F2]]))).rowCount).toBe(0);
      expect((await as(who, (db) => db.query("select * from app.record_permissions where record_id = any($1)", [[F1, F2]]))).rowCount).toBe(0);
    }
  });

  it("attachments: file names of restricted documents do not leak", async () => {
    for (const who of [U.contributorB, U.colleagueA, U.admin, U.coordinator]) {
      expect((await as(who, (db) => db.query("select file_name from app.documents"))).rowCount).toBe(0);
    }
    expect((await as(U.contributorA, (db) => db.query("select file_name from app.documents"))).rows[0].file_name).toContain(TOKEN);
  });
});

describe("joins, counts, search, exports and reports", () => {
  it("issue joins exclude restricted links and their evidence", async () => {
    const forOwner = await as(U.researcher, (db) => issueDetail(db, issue03));
    expect(forOwner.evidence.map((e) => e.code)).toContain("EV-9002");
    const forCoord = await as(U.coordinator, (db) => issueDetail(db, issue03));
    expect(forCoord.evidence.map((e) => e.code)).not.toContain("EV-9002");
  });

  it("list counts do not reveal hidden records", async () => {
    const own = (await as(U.researcher, (db) => listIssues(db, { codes: "03" })))[0];
    const other = (await as(U.coordinator, (db) => listIssues(db, { codes: "03" })))[0];
    expect(own.evidence_count).toBe(other.evidence_count + 1);
    const d1 = await as(U.researcher, (db) => dashboard(db));
    const d2 = await as(U.coordinator, (db) => dashboard(db));
    expect(d1.totals.evidence).toBe(d2.totals.evidence + 1);
  });

  it("full-text search and autocomplete-style queries return nothing to the unauthorised", async () => {
    expect((await as(U.researcher, (db) => search(db, TOKEN))).map((r) => r.code)).toEqual(["EV-9002"]);
    expect(await as(U.contributorA, (db) => search(db, TOKEN))).toEqual([{ kind: "evidence", code: "EV-9001", title: expect.any(String), href: "/evidence/items/EV-9001", rank: expect.any(Number) }]);
    for (const who of [U.coordinator, U.reviewer, U.publisherA, U.admin, U.contributorB, U.colleagueA]) {
      expect(await as(who, (db) => search(db, TOKEN))).toEqual([]);
    }
  });

  it("table exports only contain authorised rows", async () => {
    const rows = await as(U.coordinator, (db) => listEvidence(db, {}));
    expect(rows.map((r) => r.code).filter((c) => c.startsWith("EV-9"))).toEqual(["EV-9003"]); // EV-8001 is the team-shared pre-migration fixture
  });

  it("generated reports include only authorised records", async () => {
    const r1 = await as(U.researcher, (db) => buildReport(db, "issue", "03"));
    const r2 = await as(U.coordinator, (db) => buildReport(db, "issue", "03"));
    expect(r1!.recordIds).toContain(F2);
    expect(r2!.recordIds).not.toContain(F2);
    expect(JSON.stringify(r2)).not.toContain(TOKEN);
    // anonymous and non-members get no report at all
    expect(await as(U.contributorB, (db) => buildReport(db, "issue", "03"))).toBeNull();
    expect(await as(null, (db) => buildReport(db, "issue", "03"))).toBeNull();
  });

  it("a saved snapshot is never broader than its records, even if the snapshot itself is shared", async () => {
    const snap = await as(U.researcher, async (db) => {
      const r = await buildReport(db, "issue", "03");
      const id = await createRecord(db, "report_snapshots", "restricted");
      await insertRow(db, "report_snapshots", id, { code: "RPT-9001", template: "issue", title: "t", audience: "test", content: JSON.stringify(r), included_record_ids: r!.recordIds });
      await db.query("insert into app.record_permissions(record_id, user_id, level) values ($1, $2, 1)", [id, await uid(U.coordinator)]);
      return id;
    });
    expect((await as(U.researcher, (db) => db.query("select 1 from app.report_snapshots where id = $1", [snap]))).rowCount).toBe(1);
    expect((await as(U.coordinator, (db) => db.query("select 1 from app.report_snapshots where id = $1", [snap]))).rowCount).toBe(0);
  });
});

describe("writes are denied without permission", () => {
  it("cannot update another user's restricted record", async () => {
    const r = await as(U.contributorB, (db) => db.query("update app.evidence_items set claim = 'x' where id = $1", [F1]));
    expect(r.rowCount).toBe(0);
  });
  it("read-only grant does not allow edit; cannot link from a hidden record", async () => {
    await expect(as(U.coordinator, async (db) => {
      const l = await createRecord(db, "evidence_links", "team");
      await insertRow(db, "evidence_links", l, { evidence_id: F2, issue_id: issue03, stance: "context" });
    })).rejects.toThrow(/row-level security/);
  });
  it("admins cannot grant themselves access to someone else's record", async () => {
    await expect(as(U.admin, async (db) => db.query("insert into app.record_permissions(record_id, user_id, level) values ($1, app.current_user_id(), 1)", [F2]))).rejects.toThrow(/row-level security/);
  });
  it("contributors without the researcher role cannot see or edit seed issues", async () => {
    expect((await as(U.contributorB, (db) => db.query("select * from app.issues"))).rowCount).toBe(0);
    expect((await as(U.contributorB, (db) => db.query("update app.issues set title = 'x'"))).rowCount).toBe(0);
  });
  it("the application role cannot read credentials or sessions and cannot write the public schema", async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    try {
      await expect(c.query("select * from app.user_credentials")).rejects.toThrow(/permission denied/);
      await expect(c.query("select * from app.sessions")).rejects.toThrow(/permission denied/);
      await expect(c.query("insert into pub.releases(release_code, kind, title, as_of) values ('x','x','x',now())")).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });
  it("audit log is append-only", async () => {
    await expect(owner((c) => c.query("delete from app.audit_events"))).rejects.toThrow(/append-only/);
  });
});

describe("explicit grant and revocation", () => {
  it("user grant gives access to the record but not to its separately-restricted link; revocation is immediate", async () => {
    await as(U.researcher, async (db) => db.query("insert into app.record_permissions(record_id, user_id, level) values ($1, $2, 1)", [F2, await uid(U.reviewer)]));
    expect(await readEvidence(U.reviewer, F2)).toBe(1);
    expect((await as(U.reviewer, (db) => issueDetail(db, issue03))).evidence.map((e) => e.code)).not.toContain("EV-9002");
    await as(U.researcher, async (db) => db.query("insert into app.record_permissions(record_id, user_id, level) values ($1, $2, 1)", [F2link, await uid(U.reviewer)]));
    expect((await as(U.reviewer, (db) => issueDetail(db, issue03))).evidence.map((e) => e.code)).toContain("EV-9002");
    await as(U.researcher, async (db) => db.query("delete from app.record_permissions where record_id = any($1) and user_id = $2", [[F2, F2link], await uid(U.reviewer)]));
    expect(await readEvidence(U.reviewer, F2)).toBe(0);
    expect((await as(U.reviewer, (db) => issueDetail(db, issue03))).evidence.map((e) => e.code)).not.toContain("EV-9002");
  });

  it("group grant follows membership; removing the member revokes access", async () => {
    await as(U.contributorA, (db) => db.query("insert into app.record_permissions(record_id, group_id, level) values ($1, $2, 1)", [F1, groupId]));
    expect(await readEvidence(U.contributorB, F1)).toBe(0);
    await owner(async (c) => c.query("insert into app.group_members(group_id, user_id) values ($1, $2)", [groupId, await uid(U.contributorB)]));
    expect(await readEvidence(U.contributorB, F1)).toBe(1);
    expect(await readEvidence(U.colleagueA, F1)).toBe(0); // same organisation, not a member
    await owner(async (c) => c.query("delete from app.group_members where group_id = $1 and user_id = $2", [groupId, await uid(U.contributorB)]));
    expect(await readEvidence(U.contributorB, F1)).toBe(0);
  });

  it("disabled accounts lose all access", async () => {
    const id = await uid(U.contributorA);
    await owner((c) => c.query("update app.users set status = 'disabled' where id = $1", [id]));
    expect(await readEvidence(U.contributorA, F1)).toBe(0);
    await owner((c) => c.query("update app.users set status = 'active' where id = $1", [id]));
    expect(await readEvidence(U.contributorA, F1)).toBe(1);
  });

  it("only managers can change disclosure settings", async () => {
    await expect(as(U.reviewer, (db) => db.query("update app.records set derived_publication_permission = 'granted' where id = $1", [F3]))).rejects.toThrow(/manage permission/);
  });
});

describe("public release model", () => {
  const pub = () => new Client({ connectionString: process.env.DATABASE_PUBLIC_URL });

  it("public role cannot query private tables at all", async () => {
    const c = pub();
    await c.connect();
    try {
      await expect(c.query("select * from app.issues")).rejects.toThrow(/permission denied/);
      await expect(c.query("select app.access_level(gen_random_uuid())")).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });

  it("requires derived-publication permission and two distinct publishers; snapshot is isolated from later edits; withdrawal hides it", async () => {
    const issue01 = await as(U.researcher, async (db) => (await getIssue(db, "01")).id);
    const propose = async () => as(U.publisherA, async (db) => {
      const rows = (await db.query(`select i.id, i.code, i.title, i.definition, c.name as community from app.issues i join app.communities c on c.id = i.lead_community_id where i.id = $1`, [issue01])).rows;
      const id = await createRecord(db, "publication_requests", "restricted");
      await insertRow(db, "publication_requests", id, {
        code: `PUB-9${Math.floor(Math.random() * 1e6)}`, kind: "taxonomy", title: "Synthetic taxonomy release",
        payload: JSON.stringify({ items: rows.map((r) => ({ type: "issue", code: r.code, title: r.title, body: { community: r.community, definition: r.definition } })) }),
        source_record_ids: [issue01],
      });
      await db.query("insert into app.record_permissions(record_id, user_id, level) values ($1, $2, 2)", [id, await uid(U.publisherB)]);
      return id;
    });
    const approve = (email: string, req: string) => as(email, async (db) => {
      const a = await createRecord(db, "publication_approvals", "team");
      await insertRow(db, "publication_approvals", a, { request_id: req, approver_id: await uid(email), statement: "checked" });
    });
    const req = await propose();
    await approve(U.publisherA, req);
    await expect(as(U.publisherA, (db) => db.query("select app.publish_request($1)", [req]))).rejects.toThrow(/two distinct publisher approvals/);
    await approve(U.publisherB, req);
    await expect(as(U.publisherA, (db) => db.query("select app.publish_request($1)", [req]))).rejects.toThrow(/derived-publication permission/);
    await as(U.coordinator, (db) => db.query("update app.records set derived_publication_permission = 'granted' where id = $1", [issue01]));
    await expect(as(U.publisherB, (db) => db.query("select app.publish_request($1)", [req]))).rejects.toThrow(/manage permission/); // only the request owner publishes
    await as(U.publisherA, (db) => db.query("select app.publish_request($1)", [req]));

    const c = pub();
    await c.connect();
    try {
      const items = (await c.query("select i.item_code, i.title, i.body from pub.release_items i join pub.releases r on r.id = i.release_id where r.title = 'Synthetic taxonomy release'")).rows;
      expect(items).toHaveLength(1);
      expect(items[0].item_code).toBe("01");
      expect(Object.keys(items[0].body).sort()).toEqual(["community", "definition"]); // allow-listed fields only
      const all = JSON.stringify((await c.query("select * from pub.release_items")).rows);
      expect(all).not.toContain(TOKEN);
      expect(all).not.toMatch(/source_values|owner_user_id|import_key|import_hash|access_level|locally_modified|evidence_narrative|engagement/);

      // private edit after publication does not change the public copy
      await as(U.researcher, (db) => db.query("update app.issues set title = 'PRIVATE DRAFT TITLE' where id = $1", [issue01]));
      const after = (await c.query("select title from pub.release_items where item_code = '01'")).rows.map((r) => r.title);
      expect(after).not.toContain("PRIVATE DRAFT TITLE");

      await as(U.publisherA, (db) => db.query("select app.withdraw_release($1)", [req]));
      expect((await c.query("select * from pub.releases where title = 'Synthetic taxonomy release'")).rowCount).toBe(0);
      expect((await c.query("select * from pub.release_items")).rowCount).toBe(0);
    } finally {
      await c.end();
      await as(U.researcher, (db) => db.query("update app.issues set title = 'Producer identification and supply attribution' where id = $1", [issue01]));
    }
  });
});
