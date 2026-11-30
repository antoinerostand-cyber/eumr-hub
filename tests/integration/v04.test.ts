/**
 * v04 acceptance tests (addendum §5). December records are SYNTHETIC and exist only in the test database.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { runImport } from "../../src/importer/apply";
import { mergeVerdicts, parsePeriodKey } from "../../src/importer/plan_v04";
import { compare, monthView, type MonthView } from "../../src/lib/monthly";
import { createRecord, insertRow } from "../../src/lib/records";
import { PRE_MIGRATION_EVIDENCE, WORKBOOK_V04 } from "../setup/testdb";
import { as, owner, uid, U } from "./helpers";
import type { Db } from "../../src/lib/db";

const NOV = "2026-11", DEC = "2026-12";
const row = (v: MonthView, code: string) => v.rows.find((r) => r.code === code)!;
const qid = async (db: Db, code: string) => (await db.query(`select id from app.sub_issues where code = $1 and taxonomy_version = 'v03'`, [code])).rows[0].id as string;

async function review(email: string, code: string, values: Record<string, unknown>, sharing: "team" | "restricted" = "team") {
  return as(email, async (db) => {
    const id = await createRecord(db, "observations", sharing);
    await insertRow(db, "observations", id, { period: DEC, sub_issue_id: await qid(db, code), review_date: "2026-12-30", ...values });
    return id;
  });
}

describe("v04 import and taxonomy migration", () => {
  it("imported 22 issues and 66 questions; after the coal cutover oil & gas has 21 active issues, 63 active questions, three per issue", async () => {
    const imported = await owner((c) => c.query(`select count(*)::int n from app.sub_issues s join app.records r on r.id = s.id where s.workspace = 'og' and s.taxonomy_version = 'v03' and r.source_row is not null`));
    expect(imported.rows[0].n).toBe(66);
    const r = await owner((c) => c.query(`select i.code, count(*)::int n from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
      where s.taxonomy_version = 'v03' and s.workspace = 'og' and s.active and i.active group by 1`));
    expect(r.rowCount).toBe(21);
    expect(r.rows.every((x) => x.n === 3)).toBe(true);
    const moved = await owner((c) => c.query(`select string_agg(code, ',' order by code) c from app.sub_issues where workspace = 'og' and taxonomy_version = 'v03' and not active`));
    expect(moved.rows[0].c).toBe("09.03,21.01,21.02,21.03,22.02");
    const added = await owner((c) => c.query(`select code, title from app.sub_issues where code in ('09.04','22.04') order by code`));
    expect(added.rows.map((x) => x.title)).toEqual(["Independent verification and accreditation equivalence", "Decommissioned offshore wells and installations"]);
    expect(Number((await owner((c) => c.query(`select count(*) from app.communities`))).rows[0].count)).toBe(4);
    expect((await owner((c) => c.query(`select value from app.settings where key = 'active_taxonomy'`))).rows[0].value).toBe("v03");
  });

  it("maps all 69 legacy questions exactly once, per the crosswalk", async () => {
    const r = await owner((c) => c.query(`select a.code legacy, b.code active from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id join app.sub_issues b on b.id = l.active_sub_issue_id`));
    expect(r.rowCount).toBe(69);
    expect(new Set(r.rows.map((x) => x.legacy)).size).toBe(69);
    const m = Object.fromEntries(r.rows.map((x) => [x.legacy, x.active]));
    expect([m["07.01"], m["07.02"], m["07.03"], m["07.04"]]).toEqual(["07.01", "07.02", "07.02", "07.03"]);
    expect([m["16.01"], m["16.02"], m["16.04"], m["16.03"]]).toEqual(["16.01", "16.02", "16.02", "16.03"]);
    expect([m["19.01"], m["19.02"], m["19.03"], m["19.04"]]).toEqual(["19.01", "19.02", "19.02", "19.03"]);
  });

  it("keeps records linked before the migration, reachable from the active question through its legacy alias", async () => {
    const r = await as(U.researcher, (db) => db.query(`select e.code, s.code legacy, s.taxonomy_version, a.code active from app.evidence_links l
      join app.evidence_items e on e.id = l.evidence_id join app.sub_issues s on s.id = l.sub_issue_id
      join app.sub_issue_lineage x on x.legacy_sub_issue_id = s.id join app.sub_issues a on a.id = x.active_sub_issue_id where e.code = $1`, [PRE_MIGRATION_EVIDENCE]));
    expect(r.rows).toEqual([{ code: PRE_MIGRATION_EVIDENCE, legacy: "07.03", taxonomy_version: "v02", active: "07.02" }]);
  });

  it("repeat import: same counts and links, no duplicate monthly rows", async () => {
    const s = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(s.errors).toBe(0);
    for (const t of ["sub_issues", "observations", "sub_issue_lineage"]) expect(s.perType[t].inserted).toBe(0);
    const o = await owner((c) => c.query(`select count(*)::int n, count(distinct (period, sub_issue_id))::int d from app.observations`));
    expect(o.rows[0].n).toBe(o.rows[0].d);
    expect(s.log.some((l) => l.code === "reconciliation" && /66\/66 rows match/.test(l.message))).toBe(true);
    expect(s.log.some((l) => l.code === "reconciliation" && /all 7 counts match/.test(l.message))).toBe(true);
  });

  it("parses period keys strictly and applies the merge rule", () => {
    expect(parsePeriodKey("2026-11|07.02")).toEqual({ period: "2026-11", code: "07.02" });
    expect(parsePeriodKey("2026-13|07.02")).toBeNull();
    expect(parsePeriodKey("2026-11|7.2")).toBeNull();
    expect(mergeVerdicts(["A2", "N1"])).toBe("N1");
    expect(mergeVerdicts(["A2", "NA"])).toBe("NA");
    expect(mergeVerdicts(["T3", "D4"])).toBe("T3");
  });
});

describe("November 2026 baseline, full authorised scope", () => {
  let v: MonthView;
  beforeAll(async () => { v = await as(U.coordinator, (db) => monthView(db, NOV)); });

  it("reproduces the workbook's stage counts from stored records, then the oil & gas view without the questions moved to coal", async () => {
    // all 66 imported November observations (as in the v04 workbook)
    const all = await owner((c) => c.query(`select impl_code, count(*)::int n from app.observations where workspace = 'og' and period = '2026-11' and is_current group by 1`));
    expect(Object.fromEntries(all.rows.map((x) => [x.impl_code, x.n]))).toEqual({ G: 2, D: 14, S: 31, P: 4, U: 15 });
    // oil & gas view: 61 assessed + 2 new questions not yet assessed
    expect(v.stageCounts).toEqual({ G: 2, D: 14, S: 29, P: 4, U: 12, R: 0, X: 2 });
    expect(v.verdictCounts).toEqual({ N1: 3, A2: 51, T3: 3, D4: 4, E5: 0, NA: 2 });
    expect(v.total).toBe(63);
  });

  it("claims no monthly progress for the baseline", () => {
    expect(v.comparisons["First observation"]).toBe(61);
    expect(v.comparisons["Stage changed"] + v.comparisons["Milestone update"]).toBe(0);
  });

  it("regression 07.02: Procedure specified · Accreditation with an open condition (N1)", () => {
    const r = row(v, "07.02");
    expect([r.stage, r.obs?.setting, r.verdict, r.openCondition]).toEqual(["S", "Accreditation", "N1", true]);
    expect(r.obs?.component_verdicts).toEqual({ "07.02": "A2", "07.03": "N1" });
  });

  it("pilot scope: four questions in fieldwork are two settings, not four pilots", () => {
    expect(v.fieldwork.questions).toBe(4);
    expect(v.fieldwork.settings).toEqual([{ setting: "LNG cargo", codes: ["01.01", "02.03", "03.01"] }, { setting: "Alberta retrofit", codes: ["20.01"] }]);
  });

  it("chart 5: route unresolved 2 and open condition 3 overlap (3 distinct questions)", () => {
    expect(v.routeUnresolved).toEqual(["04.03", "05.02"]);
    expect(v.openCondition.sort()).toEqual(["04.03", "05.02", "07.02"]);
    expect(new Set([...v.routeUnresolved, ...v.openCondition]).size).toBe(3);
  });
});

describe("December 2026 — synthetic monthly revisit", () => {
  let restrictedId = "";
  beforeAll(async () => {
    await as(U.coordinator, (db) => db.query(`insert into app.review_months(period, status, opened_by) values ($1, 'draft', app.current_user_id())`, [DEC]));
    // stage change (real event)
    await review(U.reviewer, "01.01", { impl_code: "U", setting: "LNG cargo", full_test_code: "T3", change_kind: "event", event_date: "2026-12-12",
      observed_milestone: "SYNTHETIC: cargo ledger completed and inspected", next_milestone: "SYNTHETIC: authority response", sources: "https://example.org/synthetic-1", movement_note: "SYNTHETIC 2026-12-12 ledger inspected" });
    // same stage, documented milestone
    await review(U.reviewer, "01.02", { impl_code: "D", setting: "Mixed supply", full_test_code: "A2", change_kind: "event", event_date: "2026-12-05",
      observed_milestone: "SYNTHETIC: mass-balance template circulated", sources: "https://example.org/synthetic-2", movement_note: "SYNTHETIC template" });
    // explicit no-change review
    await review(U.reviewer, "01.03", { impl_code: "S", setting: "EU reporting", full_test_code: "A2", change_kind: "no_new_evidence", movement_note: "No new evidence" });
    // editorial reclassification (assessment change, not a real-world event)
    await review(U.reviewer, "02.01", { impl_code: "D", setting: "Annex", full_test_code: "A2", change_kind: "editorial", movement_note: "SYNTHETIC editorial: annex is guidance, not a procedure" });
    // restricted observation on the Alberta pilot question, visible only to the researcher
    restrictedId = await review(U.researcher, "20.01", { impl_code: "U", setting: "SYNTHETIC private retrofit site", full_test_code: "D4", change_kind: "event", event_date: "2026-12-20",
      sources: "https://example.org/private-pilot", movement_note: "SYNTHETIC private commissioning record" }, "restricted");
    // 02.02 is deliberately left unreviewed
    await as(U.coordinator, (db) => db.query(`update app.review_months set status = 'closed' where period = $1`, [DEC]));
  });

  it("classifies each comparison correctly and keeps the missing review visible", async () => {
    const v = await as(U.coordinator, (db) => monthView(db, DEC));
    expect(row(v, "01.01").comparison).toBe("Stage changed");
    expect(row(v, "01.01").prev?.impl_code).toBe("P");
    expect(row(v, "01.02").comparison).toBe("Milestone update");
    expect(row(v, "01.03").comparison).toBe("No change recorded");
    expect(row(v, "02.01")).toMatchObject({ comparison: "Stage changed", editorial: true });
    expect(row(v, "02.02")).toMatchObject({ comparison: "No review", stage: "X", verdict: "NA" });
    expect(v.stageCounts.X).toBe(63 - 4);  // no carry-forward from November
    expect(v.assessed).toBe(4);
  });

  it("a hidden assessment cannot be inferred from an X cell or a movement badge", async () => {
    const forCoord = row(await as(U.coordinator, (db) => monthView(db, DEC)), "20.01");
    const forOwner = row(await as(U.researcher, (db) => monthView(db, DEC)), "20.01");
    expect(forOwner).toMatchObject({ stage: "U", comparison: "Stage changed" });
    expect(forCoord).toMatchObject({ stage: "X", comparison: "No review", obs: null });
    // the same as a question nobody reviewed
    const unreviewed = row(await as(U.coordinator, (db) => monthView(db, DEC)), "02.02");
    expect({ stage: forCoord.stage, verdict: forCoord.verdict, comparison: forCoord.comparison }).toEqual({ stage: unreviewed.stage, verdict: unreviewed.verdict, comparison: unreviewed.comparison });
    expect(JSON.stringify(await as(U.coordinator, (db) => monthView(db, DEC)))).not.toContain("private retrofit");
    expect((await as(U.coordinator, (db) => db.query(`select 1 from app.observations where id = $1`, [restrictedId]))).rowCount).toBe(0);
    for (const who of [U.contributorB, U.admin]) expect((await as(who, (db) => monthView(db, DEC))).rows).toHaveLength(0);
  });

  it("a closed month is frozen; an attributed, dated correction supersedes the record", async () => {
    await expect(review(U.reviewer, "02.02", { impl_code: "S", full_test_code: "A2", change_kind: "no_new_evidence" })).rejects.toThrow(/closed/);
    await expect(as(U.reviewer, (db) => db.query(`update app.observations set setting = 'x' where period = $1`, [DEC]))).rejects.toThrow(/closed/);
    await as(U.reviewer, async (db) => {
      const sub = await qid(db, "01.03");
      const orig = (await db.query(`select id from app.observations where period = $1 and sub_issue_id = $2 and is_current`, [DEC, sub])).rows[0].id;
      await db.query(`update app.observations set is_current = false where id = $1`, [orig]);
      const id = await createRecord(db, "observations", "team");
      await insertRow(db, "observations", id, { period: DEC, sub_issue_id: sub, impl_code: "S", setting: "EU reporting", full_test_code: "A2", change_kind: "event",
        event_date: "2026-12-18", sources: "https://example.org/synthetic-3", movement_note: "SYNTHETIC late-found event", corrects_id: orig, correction_reason: "2027-01-03: missed source" });
    });
    const v = await as(U.coordinator, (db) => monthView(db, DEC));
    expect(row(v, "01.03")).toMatchObject({ comparison: "Milestone update" });
    expect(row(v, "01.03").obs?.corrects_id).toBeTruthy();
    const hist = await owner((c) => c.query(`select count(*)::int n, count(*) filter (where is_current)::int cur from app.observations o join app.sub_issues s on s.id = o.sub_issue_id where s.code = '01.03' and o.period = $1`, [DEC]));
    expect(hist.rows[0]).toEqual({ n: 2, cur: 1 });
  });

  it("November remains reproducible after December activity", async () => {
    const v = await as(U.coordinator, (db) => monthView(db, NOV));
    expect(v.stageCounts).toEqual({ G: 2, D: 14, S: 29, P: 4, U: 12, R: 0, X: 2 });
    expect(v.verdictCounts).toEqual({ N1: 3, A2: 51, T3: 3, D4: 4, E5: 0, NA: 2 });
  });

  it("a closed month cannot be reopened, and only coordinators open months", async () => {
    await expect(as(U.coordinator, (db) => db.query(`update app.review_months set status = 'draft' where period = $1`, [DEC]))).rejects.toThrow(/cannot be reopened/);
    await expect(as(U.reviewer, (db) => db.query(`insert into app.review_months(period) values ('2027-01')`))).rejects.toThrow(/row-level security/);
    expect(await uid(U.coordinator)).toBeTruthy();
  });

  it("comparison rules are pure functions of the two observations", () => {
    const o = (impl: string, kind = "event") => ({ impl_code: impl, change_kind: kind }) as never;
    expect(compare(null, o("S")).comparison).toBe("No review");
    expect(compare(o("X"), o("S")).comparison).toBe("No review");
    expect(compare(o("S"), null).comparison).toBe("First observation");
    expect(compare(o("S"), o("X")).comparison).toBe("First observation");
    expect(compare(o("U"), o("P")).comparison).toBe("Stage changed");
    expect(compare(o("U", "event"), o("U")).comparison).toBe("Milestone update");
    expect(compare(o("U", "no_new_evidence"), o("U")).comparison).toBe("No change recorded");
  });
});
