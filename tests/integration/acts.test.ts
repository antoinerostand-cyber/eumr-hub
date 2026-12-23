/** Commission implementing acts: seeded once, re-run reuses the same records; RLS applies; events stay separate. */
import { describe, expect, it } from "vitest";
import { seedCommissionActs } from "../../scripts/seed-commission-acts";
import { instrumentDetail, listCases, listDeadlines, listInstruments } from "../../src/lib/acts";
import { as, owner, U } from "./helpers";

describe("Commission implementing acts", () => {
  it("keeps the law in force, the agreed text and the three future acts apart", async () => {
    const acts = await as(U.researcher, (db) => listInstruments(db));
    const by = (c: string) => acts.find((a) => a.code === c)!;
    expect(by("IA-001").text_status).toBe("in_force");
    expect(by("IA-002").text_status).toBe("agreed_text");
    for (const c of ["IA-003", "IA-004", "IA-005"]) {
      expect(by(c)).toMatchObject({ text_status: "future_act", instrument_kind: "implementing_act", status: "expected", parent_code: "IA-002" });
      expect(new Date(by(c).due_date).toISOString().slice(0, 10)).toBe("2027-12-31");
    }
    expect(by("IA-005").scope_kind).toBe("country_procedure"); // a procedure, not a decision on a given country
  });

  it("records consultation/adoption/OJ as separate events, with planned and provisional dates labelled", async () => {
    const a = await as(U.researcher, (db) => instrumentDetail(db, "IA-002"));
    expect(a!.events.map((e: { event_kind: string; date_status: string }) => `${e.event_kind}:${e.date_status}`))
      .toEqual(["agreement:actual", "other:actual", "other:actual", "parliament_position:actual", "other:actual", "other:actual", "council_adoption:provisional", "oj_publication:planned"]);
  });

  it("records the deadlines of the agreed text, with previous dates only where the text states them", async () => {
    const a = await as(U.researcher, (db) => instrumentDetail(db, "IA-002"));
    const d = (art: string) => a!.deadlines.find((x: { article: string }) => x.article === art);
    const iso = (v: string | Date | null) => (v ? new Date(v).toISOString().slice(0, 10) : null);
    expect(a!.deadlines).toHaveLength(12);
    expect([iso(d("Art. 28(1)").deadline_date), iso(d("Art. 28(1)").previous_date), d("Art. 28(1)").obligated_party]).toEqual(["2030-05-31", "2028-05-31", "importers"]);
    expect([iso(d("Art. 29(1)").deadline_date), iso(d("Art. 29(1)").previous_date)]).toEqual(["2030-08-05", "2028-08-05"]);
    expect([iso(d("Art. 29(2)").deadline_date), iso(d("Art. 29(2)").previous_date)]).toEqual(["2031-08-05", "2030-08-05"]);
    for (const art of ["Art. 28(3)", "Art. 28(5)", "Art. 28(6)"]) expect([iso(d(art).deadline_date), d(art).obligated_party]).toEqual(["2027-12-31", "commission"]);
    expect(iso(d("Art. 12(3)(a)").deadline_date)).toBe("2029-02-05");
    expect(iso(d("Art. 12(3)(a)").previous_date)).toBe("2027-02-05"); // OIES, Dec 2026
    expect(iso(d("Art. 12(3)(b)").previous_date)).toBe("2028-08-05");
    expect(a!.deadlines.every((x: { legal_status: string }) => x.legal_status === "agreed_text")).toBe(true);
    const all = await as(U.researcher, (db) => listDeadlines(db));
    const dated = all.filter((x: { deadline_date: string | null }) => x.deadline_date).map((x: { deadline_date: string }) => iso(x.deadline_date));
    expect(dated).toEqual([...dated].sort());
    expect(all.at(-1).deadline_date).toBeNull(); // the undated delegated act comes last
    expect(all).toHaveLength(15);
    expect(await as(U.contributorB, (db) => listDeadlines(db))).toHaveLength(0);
  });

  it("records the unchanged deadlines of the Regulation in force (OIES, Dec 2026) on IA-001", async () => {
    const a = await as(U.researcher, (db) => instrumentDetail(db, "IA-001"));
    const iso = (v: string | Date | null) => (v ? new Date(v).toISOString().slice(0, 10) : null);
    expect(a!.deadlines.map((x: { article: string; deadline_date: string | null; legal_status: string }) => [x.article, iso(x.deadline_date), x.legal_status]))
      .toEqual([["Art. 27(1)", "2027-05-31", "in_force"], ["Art. 29(4)", "2027-08-05", "in_force"], ["Art. 29(6)", null, "in_force"]]);
    // owner-validated wording, appended once, with R40 as a source
    const rows = (await owner((c) => c.query(`select q.code, q.assessment_text, (select count(*) from app.sub_issue_sources l join app.sources s on s.id = l.source_id
      where l.sub_issue_id = q.id and s.title like 'Postponing EU Methane%')::int as n from app.sub_issues q where q.code in ('06.02','11.02','10.03') and q.taxonomy_version = 'v03' order by q.code`))).rows;
    for (const r of rows) expect([r.code, r.assessment_text.split("OIES, Dec 2026 (R40):").length, r.n]).toEqual([r.code, 2, 1]);
  });

  it("links questions and cases, with an explicit evidence state", async () => {
    const a = await as(U.researcher, (db) => instrumentDetail(db, "IA-004"));
    expect(a!.questions.map((q: { code: string }) => q.code)).toEqual(["07.01", "07.02", "09.01", "09.04", "14.02", "15.02", "16.02"]); // 15.02 since D49
    expect(a!.cases.map((c: { code: string; evidence_state: string; status: string }) => `${c.code}:${c.evidence_state}:${c.status}`))
      .toEqual(["CASE-001:missing_document:proposed", "CASE-003:missing_document:proposed"]);
    const ia5 = await as(U.researcher, (db) => instrumentDetail(db, "IA-005"));
    expect(ia5!.cases).toHaveLength(0);
  });

  it("a second run reuses the same records and changes nothing", async () => {
    const before = await owner((c) => c.query(`select (select count(*) from app.legal_instruments)::int i, (select count(*) from app.instrument_events)::int e,
      (select count(*) from app.instrument_questions)::int q, (select count(*) from app.commission_cases)::int c, (select count(*) from app.instrument_cases)::int l, (select count(*) from app.instrument_deadlines)::int d`));
    const r = await seedCommissionActs(process.env.DATABASE_OWNER_URL!, true);
    expect(r.unresolved).toEqual([]);
    expect(r.report.every((l) => l.startsWith("kept"))).toBe(true);
    const after = await owner((c) => c.query(`select (select count(*) from app.legal_instruments)::int i, (select count(*) from app.instrument_events)::int e,
      (select count(*) from app.instrument_questions)::int q, (select count(*) from app.commission_cases)::int c, (select count(*) from app.instrument_cases)::int l, (select count(*) from app.instrument_deadlines)::int d`));
    expect(after.rows[0]).toEqual(before.rows[0]);
  });

  it("is invisible to an account without access, and scoped to the oil & gas workspace", async () => {
    expect(await as(U.contributorB, (db) => listInstruments(db))).toHaveLength(0);
    expect(await as(U.contributorB, (db) => listCases(db))).toHaveLength(0);
    expect((await as(U.admin, (db) => db.query("select * from app.instrument_events"))).rowCount).toBe(0);
  });
});
