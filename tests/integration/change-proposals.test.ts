/** Change proposals and monthly committee (D54): who may propose, see and decide; what a decision applies; calendar. */
import { beforeAll, describe, expect, it } from "vitest";
import { withUser, type Db } from "../../src/lib/db";
import { committeeMonths, currentValue, fingerprint, monthDecisions, monthPile, myProposals, PROPOSAL_FIELDS, wordDiff } from "../../src/lib/changeProposals";
import { as, owner, uid, U } from "./helpers";

const P = "2031-01", NEXT = "2031-02";
const PROPOSER = "proposer@example.org", MEMBER = "member@example.org";
let q1 = "", q2 = "", issue = "", coal = "";

const submit = (who: string, target: string, field: string, value: string, o: { kind?: string; minor?: boolean; sources?: string } = {}) =>
  as(who, async (db) => {
    const code = (await db.query("select app.submit_proposal($1,$2,$3,$4,$5,$6,$7,$8) as c", [o.kind ?? "question", target, field, value, "SYNTHETIC reason", o.sources ?? null, null, !!o.minor])).rows[0].c as string;
    return (await db.query("select id from app.change_proposals where code = $1", [code])).rows[0].id as string;
  });
type D = { period?: string; reason?: string; final?: string; expected?: string; merge?: string[]; fast?: boolean };
const decide = (who: string, id: string, decision: string, o: D = {}) => as(who, async (db) => {
  const p = (await db.query("select question_id, issue_id, field from app.change_proposals where id = $1", [id])).rows[0];
  const cur = p ? await currentValue(db, p.question_id ? "question" : "issue", p.question_id ?? p.issue_id, p.field, o.period ?? P) : null;
  await db.query("select app.decide_proposal($1,$2,$3,$4,$5,$6,$7::uuid[],$8)", [id, o.period ?? P, decision, o.reason ?? "SYNTHETIC decision", o.final ?? null, o.expected ?? fingerprint(cur), o.merge ?? [], !!o.fast]);
});
const status = (id: string) => owner(async (c) => (await c.query("select status from app.change_proposals where id = $1", [id])).rows[0].status);
const title = (id: string) => owner(async (c) => (await c.query("select title from app.sub_issues where id = $1", [id])).rows[0].title);
const pile = (period: string, ws = "og") => uid(U.coordinator).then((u) => withUser(u, (db) => monthPile(db, period), { workspace: ws }));

beforeAll(async () => {
  await owner(async (c) => {
    for (const [email, role] of [[PROPOSER, "proposer"], [MEMBER, "committee"]]) {
      const id = (await c.query("insert into app.users(email, display_name, status) values ($1, $2, 'active') returning id", [email, `SYNTHETIC ${role}`])).rows[0].id;
      await c.query("insert into app.role_grants(user_id, role) values ($1, $2)", [id, role]);
      await c.query("insert into app.group_members(group_id, user_id) select id, $1 from app.groups where slug = 'readers'", [id]);
    }
    const q = (await c.query("select id from app.sub_issues where taxonomy_version = 'v03' and active and workspace = 'og' order by code limit 2")).rows;
    [q1, q2] = [q[0].id, q[1].id];
    issue = (await c.query("select id from app.issues where active and workspace = 'og' order by code limit 1")).rows[0].id;
    coal = (await c.query("select id from app.sub_issues where active and workspace = 'coal' order by code limit 1")).rows[0].id;
  });
  await as(U.coordinator, (db) => db.query("insert into app.review_months(workspace, period, status) values ('og', $1, 'draft'), ('og', $2, 'draft'), ('coal', $1, 'draft')", [P, NEXT]));
});

describe("who may propose and see", () => {
  it("lists the same fields in the application and in the database", async () => {
    for (const k of ["question", "issue"] as const)
      expect((await owner((c) => c.query("select app.proposal_fields($1) as f", [k]))).rows[0].f).toEqual(PROPOSAL_FIELDS[k].map(([f]) => f));
  });

  it("a reader cannot propose; a proposer can, but still cannot edit or create content", async () => {
    await expect(submit(U.reader, q1, "title", "x")).rejects.toThrow(/not authorised to propose/);
    await expect(submit(U.contributorB, q1, "title", "x")).rejects.toThrow(/not available/); // may propose, cannot read this question
    const before = await title(q1);
    const id = await submit(PROPOSER, q1, "title", "SYNTHETIC title");
    expect(await title(q1)).toBe(before);
    expect((await as(PROPOSER, (db) => db.query("update app.sub_issues set title = 'x' where id = $1", [q1]))).rowCount).toBe(0);
    await expect(as(PROPOSER, (db) => db.query("insert into app.records(record_type, owner_user_id) values ('sources', app.current_user_id())"))).rejects.toThrow(/row-level security/);
    await as(PROPOSER, (db) => db.query("select app.withdraw_proposal($1)", [id]));
    expect(await status(id)).toBe("withdrawn");
  });

  it("only the author and the committee see a proposal; nobody writes the tables directly", async () => {
    const id = await submit(PROPOSER, q1, "success_criterion", "SYNTHETIC criterion");
    const sees = async (who: string | null) => (await as(who, (db) => db.query("select 1 from app.change_proposals where id = $1", [id]))).rowCount;
    for (const who of [PROPOSER, MEMBER, U.coordinator]) expect(await sees(who)).toBe(1);
    for (const who of [null, U.reader, U.researcher, U.contributorB, U.admin]) expect(await sees(who)).toBe(0);
    for (const sql of ["update app.change_proposals set status = 'accepted'", "delete from app.proposal_decisions", "insert into app.proposal_decisions default values"])
      await expect(as(U.coordinator, (db) => db.query(sql))).rejects.toThrow(/permission denied/);
    await expect(as(U.researcher, (db) => db.query("select app.withdraw_proposal($1)", [id]))).rejects.toThrow(/no longer be withdrawn/);
    await as(PROPOSER, (db) => db.query("select app.withdraw_proposal($1)", [id]));
  });

  it("refuses an unknown field, an invalid value, an empty reason and an unchanged value", async () => {
    await expect(submit(PROPOSER, q1, "code", "99.99")).rejects.toThrow(/cannot be proposed/);
    await expect(submit(PROPOSER, issue, "readiness", "open", { kind: "issue" })).rejects.toThrow(/cannot be proposed/);
    await expect(submit(PROPOSER, q1, "readiness", "excellent")).rejects.toThrow(/status from the list/);
    await expect(submit(PROPOSER, q1, "title", "two\nlines")).rejects.toThrow(/one line/);
    await expect(submit(PROPOSER, q1, "title", ` ${await title(q1)}\r\n`)).rejects.toThrow(/same as the current/);
    await expect(as(PROPOSER, (db) => db.query("select app.submit_proposal('question',$1,'title','x',' ',null,null,false)", [q1]))).rejects.toThrow(/why the change/);
  });
});

describe("decisions", () => {
  it("stacks proposals on one item; accepting one with changes applies it and settles the others", async () => {
    const before = await title(q1);
    const a = await submit(PROPOSER, q1, "title", "SYNTHETIC title A"), b = await submit(U.researcher, q1, "title", "SYNTHETIC title B"), c = await submit(PROPOSER, q1, "title", "SYNTHETIC title C");
    expect((await pile(P)).pile.map((p) => p.id)).toEqual(expect.arrayContaining([a, b, c]));
    for (const who of [MEMBER, PROPOSER, U.researcher, U.reviewer, U.admin]) await expect(decide(who, a, "accept")).rejects.toThrow(/Only a coordinator/);
    await expect(decide(U.coordinator, a, "accept", { reason: "  " })).rejects.toThrow(/reason/);
    await decide(U.coordinator, a, "accept", { final: "SYNTHETIC title A+B", merge: [b] });
    expect(await title(q1)).toBe("SYNTHETIC title A+B");
    expect([await status(a), await status(b), await status(c)]).toEqual(["accepted", "merged", "pending"]);
    await expect(decide(U.coordinator, a, "reject")).rejects.toThrow(/already been settled/);
    // the change is attributed and versioned like any edit
    const rev = await owner((x) => x.query("select old_row->>'title' o, new_row->>'title' n, actor_id from app.revisions where record_id = $1 order by id desc limit 1", [q1]));
    expect(rev.rows[0]).toEqual({ o: before, n: "SYNTHETIC title A+B", actor_id: await uid(U.coordinator) });
    const mine = await as(U.researcher, (db) => myProposals(db));
    expect(mine.find((p) => p.id === b)!.decisions[0]).toMatchObject({ decision: "merged", reason: "SYNTHETIC decision", final_value: "SYNTHETIC title A+B" });
    await decide(U.coordinator, c, "reject");
    expect(await title(q1)).toBe("SYNTHETIC title A+B");
  });

  it("never overwrites a value changed since the committee looked at it", async () => {
    const id = await submit(PROPOSER, q2, "success_criterion", "SYNTHETIC proposal");
    const seen = fingerprint(await as(U.coordinator, (db) => currentValue(db, "question", q2, "success_criterion")));
    await as(U.researcher, (db) => db.query("update app.sub_issues set success_criterion = 'SYNTHETIC edit meanwhile' where id = $1", [q2]));
    await expect(decide(U.coordinator, id, "accept", { expected: seen })).rejects.toThrow(/current value changed/);
    expect(await status(id)).toBe("pending");
    await decide(U.coordinator, id, "accept");
    expect((await owner((c) => c.query("select success_criterion s from app.sub_issues where id = $1", [q2]))).rows[0].s).toBe("SYNTHETIC proposal");
  });

  it("an accepted status becomes the review of the month, new or existing", async () => {
    const cur = await as(MEMBER, (db) => currentValue(db, "question", q1, "readiness", P));
    const [first, second] = ["under_validation", "partially_resolved", "open"].filter((s) => s !== cur);
    await decide(U.coordinator, await submit(PROPOSER, q1, "readiness", first, { sources: "https://example.org/a" }), "accept");
    const obs = () => owner(async (c) => (await c.query("select readiness, observed_milestone, sources, movement_note, reviewer_id from app.observations where sub_issue_id = $1 and period = $2 and is_current", [q1, P])).rows);
    expect(await obs()).toMatchObject([{ readiness: first, observed_milestone: null, sources: expect.stringMatching(/https:\/\/example.org\/a$/), reviewer_id: await uid(U.coordinator) }]);
    await decide(U.coordinator, await submit(U.researcher, q1, "readiness", second), "accept");
    const o = await obs();
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ readiness: second, observed_milestone: null, sources: expect.stringMatching(/https:\/\/example.org\/a$/) });
    expect(o[0].movement_note.match(/Committee decision on CP-/g)).toHaveLength(2);
    expect((await as(U.reader, (db) => db.query("select 1 from app.observations where sub_issue_id = $1 and period = $2", [q1, P]))).rowCount).toBe(1); // shared like any review
  });

  it("members give an opinion, seen by the committee only, and never on their own proposal", async () => {
    const give = (who: string, id: string, stance: string) => as(who, (db) => db.query("select app.give_opinion($1,$2,$3)", [id, stance, "SYNTHETIC opinion"]));
    const m = await submit(MEMBER, issue, "definition", "SYNTHETIC definition M", { kind: "issue" }), id = await submit(PROPOSER, issue, "definition", "SYNTHETIC definition P", { kind: "issue" });
    await expect(give(PROPOSER, id, "for")).rejects.toThrow(/Only the committee/);
    await expect(give(MEMBER, m, "for")).rejects.toThrow(/someone else/);
    await expect(give(MEMBER, id, "maybe")).rejects.toThrow(/Choose an opinion/);
    await give(MEMBER, id, "for");
    await give(MEMBER, id, "against");
    const seen = async (who: string) => (await as(who, (db) => db.query("select stance from app.proposal_opinions where proposal_id = $1", [id]))).rows;
    expect(await seen(U.coordinator)).toEqual([{ stance: "against" }]);
    for (const who of [PROPOSER, U.reader, U.researcher]) expect(await seen(who)).toEqual([]);
    await decide(U.coordinator, id, "reject");
    await decide(U.coordinator, m, "reject");
    await expect(give(MEMBER, id, "for")).rejects.toThrow(/already been settled/);
  });

  it("a coordinator may decide on their own proposal, and it is marked", async () => {
    const c = await submit(U.coordinator, issue, "definition", "SYNTHETIC definition C", { kind: "issue" });
    await decide(U.coordinator, c, "accept");
    expect((await as(U.coordinator, (db) => myProposals(db))).find((p) => p.id === c)!.decisions[0].own_proposal).toBe(true);
    expect((await owner((x) => x.query("select definition d from app.issues where id = $1", [issue]))).rows[0].d).toBe("SYNTHETIC definition C");
  });

  it("only a correction marked minor is settled outside the meeting", async () => {
    const minor = await submit(PROPOSER, issue, "unproven", "SYNTHETIC unproven", { kind: "issue", minor: true }), major = await submit(PROPOSER, issue, "next_test", "SYNTHETIC test", { kind: "issue" });
    await expect(decide(U.coordinator, major, "accept", { fast: true })).rejects.toThrow(/minor correction/);
    await decide(U.coordinator, minor, "accept", { fast: true });
    await decide(U.coordinator, major, "reject");
  });

  it("'other' suggestions change nothing and are ticked off when carried out", async () => {
    const id = await submit(PROPOSER, q1, "other", "SYNTHETIC please add a source");
    await decide(U.coordinator, id, "accept");
    const done = async () => (await as(U.reader, (db) => monthDecisions(db, P))).length;
    expect(await done()).toBe(0); // draft month: not shown to readers
    await expect(as(MEMBER, (db) => db.query("select app.mark_proposal_done($1)", [id]))).rejects.toThrow(/Only a coordinator/);
    await as(U.coordinator, (db) => db.query("select app.mark_proposal_done($1)", [id]));
    expect((await as(U.coordinator, (db) => monthDecisions(db, P))).find((r) => r.field === "other")).toMatchObject({ done: true, final_value: "SYNTHETIC please add a source" });
  });

  it("only applies to the workspace and to an open month", async () => {
    const id = await submit(PROPOSER, coal, "title", "SYNTHETIC coal title");
    expect((await pile(P)).pile.some((p) => p.id === id)).toBe(false);
    expect((await pile(P, "coal")).pile.some((p) => p.id === id)).toBe(true);
    await expect(decide(U.coordinator, id, "accept", { period: NEXT })).rejects.toThrow(/open review month/); // not open in coal
    await expect(decide(U.coordinator, id, "accept", { period: "2026-11" })).rejects.toThrow(/open review month/); // closed
    await decide(U.coordinator, id, "reject");
  });
});

describe("calendar and report", () => {
  it("deadline and postponement move a proposal to the next month", async () => {
    const id = await submit(PROPOSER, q2, "evidence_basis", "SYNTHETIC basis"), minor = await submit(PROPOSER, q2, "regulatory_status_text", "SYNTHETIC reg", { minor: true });
    const has = async (period: string, k: "pile" | "late" | "postponed", x: string) => (await pile(period))[k].some((p) => p.id === x);
    const setDates = (db: Db) => db.query("update app.review_months set proposals_deadline = '2020-01-01', committee_date = '2020-01-08' where workspace = 'og' and period = $1", [P]);
    expect((await as(MEMBER, setDates)).rowCount).toBe(0); // dates belong to coordinators
    await as(U.coordinator, setDates);
    expect([await has(P, "pile", id), await has(P, "late", id), await has(P, "pile", minor), await has(NEXT, "pile", id)]).toEqual([false, true, true, true]);
    await as(U.coordinator, (db) => db.query("update app.review_months set proposals_deadline = null, committee_date = null where workspace = 'og' and period = $1", [P]));
    await decide(U.coordinator, id, "defer");
    expect([await has(P, "pile", id), await has(P, "postponed", id), await has(NEXT, "pile", id)]).toEqual([false, true, true]);
    await expect(as(U.coordinator, (db) => db.query("update app.review_months set proposals_deadline = '2031-01-20', committee_date = '2031-01-10' where workspace = 'og' and period = $1", [P]))).rejects.toThrow(/committee_dates/);
    expect((await as(U.reader, (db) => committeeMonths(db))).some((m) => m.period === P)).toBe(true);
  });

  it("once the month is closed, readers see accepted changes and reasons, never authors or refusals", async () => {
    await as(U.coordinator, (db) => db.query("update app.review_months set status = 'closed' where workspace = 'og' and period = $1", [P]));
    const rows = await as(U.reader, (db) => monthDecisions(db, P));
    expect(rows.find((r) => r.field === "title")).toMatchObject({ final_value: "SYNTHETIC title A+B", merged: 1, minor: false });
    expect(rows.find((r) => r.field === "unproven")).toMatchObject({ minor: true });
    expect(JSON.stringify(rows)).not.toMatch(/SYNTHETIC title C|SYNTHETIC test|author|proposer/);
    expect(await as(U.contributorB, (db) => monthDecisions(db, P))).toEqual([]); // cannot read the questions
    expect(await as(null, (db) => monthDecisions(db, P))).toEqual([]);
    // a status whose review is no longer shared disappears from the report of those who cannot read it
    const hasStatus = async () => (await as(U.reader, (db) => monthDecisions(db, P))).some((r) => r.field === "readiness");
    expect(await hasStatus()).toBe(true);
    await owner((c) => c.query("delete from app.record_permissions where group_id = (select id from app.groups where slug = 'readers') and record_id = (select id from app.observations where sub_issue_id = $1 and period = $2 and is_current)", [q1, P]));
    expect(await hasStatus()).toBe(false);
  });

  it("a proposal survives the deletion of its question, and can then only be rejected", async () => {
    const [rid, parent] = await owner(async (c) => {
      const r = (await c.query("insert into app.records(record_type, owner_user_id) values ('sub_issues', $1) returning id", [await uid(U.researcher)])).rows[0].id;
      await c.query("insert into app.record_permissions(record_id, group_id, level) select $1, id, 2 from app.groups where slug = 'core-research-team'", [r]);
      const i = (await c.query("select id, code from app.issues where id = $1", [issue])).rows[0];
      await c.query("insert into app.sub_issues(id, code, parent_issue_id, title, taxonomy_version) values ($1, $2, $3, 'SYNTHETIC question', 'v03')", [r, `${i.code}.98`, i.id]);
      return [r, i.code];
    });
    const id = await submit(U.researcher, rid, "title", "SYNTHETIC retitle");
    await owner((c) => c.query("delete from app.sub_issues where id = $1", [rid]));
    const seen = (await pile(NEXT)).pile.find((p) => p.id === id)!;
    expect(seen).toMatchObject({ kind: "question", targetId: null, targetCode: `${parent}.98`, targetTitle: "SYNTHETIC question" });
    const sees = async (who: string) => (await as(who, (db) => db.query("select 1 from app.change_proposals where id = $1", [id]))).rowCount;
    expect([await sees(U.researcher), await sees(U.coordinator), await sees(MEMBER)]).toEqual([1, 1, 0]); // rights on the target are unknown now
    await expect(decide(U.coordinator, id, "accept", { period: NEXT })).rejects.toThrow(/deleted since/);
    await decide(U.coordinator, id, "reject", { period: NEXT });
    expect(await status(id)).toBe("rejected");
  });
});

describe("text comparison", () => {
  it("marks added and removed words and ignores line-ending style", () => {
    expect(wordDiff("a b\r\nc", "a b\nd")).toEqual([{ t: "same", s: "a b\n" }, { t: "del", s: "c" }, { t: "add", s: "d" }]);
  });
});
