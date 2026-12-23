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
  it("imported 22 issues and 66 questions; after the coal cutover and the removal of #05 and #17 (D41) and 07.03 (D43) and the restructuring of #15 and #19 (D49) oil & gas has 19 active issues, 55 active questions, three per issue except two for #07 and #15", async () => {
    const imported = await owner((c) => c.query(`select count(*)::int n from app.sub_issues s join app.records r on r.id = s.id where s.workspace = 'og' and s.taxonomy_version = 'v03' and r.source_row is not null`));
    expect(imported.rows[0].n).toBe(56); // 66 − 6 questions of the removed issues − 07.03 − former 15.02, 15.03, 19.03 (D49; the new 15.02 and 19.03 are not imported)
    const r = await owner((c) => c.query(`select i.code, count(*)::int n from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
      where s.taxonomy_version = 'v03' and s.workspace = 'og' and s.active and i.active group by 1`));
    expect(r.rowCount).toBe(19);
    expect(r.rows.every((x) => x.n === (["07", "15"].includes(x.code) ? 2 : 3))).toBe(true);
    const moved = await owner((c) => c.query(`select string_agg(code, ',' order by code) c from app.sub_issues where workspace = 'og' and taxonomy_version = 'v03' and not active`));
    expect(moved.rows[0].c).toBe("09.03,21.01,21.02,21.03,22.02");
    const added = await owner((c) => c.query(`select code, title from app.sub_issues where code in ('09.04','22.04') order by code`));
    expect(added.rows.map((x) => x.title)).toEqual(["Show a non-EU verifier meets EU standards (Arts 8–9)", "Decommissioned offshore wells and platforms"]); // clear titles (D45)
    expect(Number((await owner((c) => c.query(`select count(*) from app.communities`))).rows[0].count)).toBe(4);
    expect((await owner((c) => c.query(`select value from app.settings where key = 'active_taxonomy'`))).rows[0].value).toBe("v03");
  });

  it("maps all 59 remaining legacy questions exactly once, per the crosswalk (69 − 6 of the removed issues − 07.04 − 15.02, 15.03, 19.04)", async () => {
    const r = await owner((c) => c.query(`select a.code legacy, b.code active from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id join app.sub_issues b on b.id = l.active_sub_issue_id`));
    expect(r.rowCount).toBe(59);
    expect(new Set(r.rows.map((x) => x.legacy)).size).toBe(59);
    const m = Object.fromEntries(r.rows.map((x) => [x.legacy, x.active]));
    // 07.01 and 07.02 swapped (D43): accreditation is now 07.01, verifier capacity 07.02
    expect([m["07.01"], m["07.02"], m["07.03"], m["07.04"]]).toEqual(["07.02", "07.01", "07.01", undefined]);
    expect([m["16.01"], m["16.02"], m["16.04"], m["16.03"]]).toEqual(["16.01", "16.02", "16.02", "16.03"]);
    expect([m["19.01"], m["19.02"], m["19.03"], m["19.04"]]).toEqual(["19.01", "19.02", "19.02", undefined]); // 19.04 removed with the former 19.03 (D49)
    expect([m["15.01"], m["15.02"], m["15.03"]]).toEqual(["15.01", undefined, undefined]);
  });

  it("keeps records linked before the migration, reachable from the active question through its legacy alias", async () => {
    const r = await as(U.researcher, (db) => db.query(`select e.code, s.code legacy, s.taxonomy_version, a.code active from app.evidence_links l
      join app.evidence_items e on e.id = l.evidence_id join app.sub_issues s on s.id = l.sub_issue_id
      join app.sub_issue_lineage x on x.legacy_sub_issue_id = s.id join app.sub_issues a on a.id = x.active_sub_issue_id where e.code = $1`, [PRE_MIGRATION_EVIDENCE]));
    expect(r.rows).toEqual([{ code: PRE_MIGRATION_EVIDENCE, legacy: "07.03", taxonomy_version: "v02", active: "07.01" }]);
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
    // the imported November observations (66 in the v04 workbook) minus the 6 questions of the removed issues #05 and #17,
    // 07.03 (D43) and the former 15.02, 15.03, 19.03 (D49)
    const all = await owner((c) => c.query(`select impl_code, count(*)::int n from app.observations where workspace = 'og' and period = '2026-11' and is_current group by 1`));
    expect(Object.fromEntries(all.rows.map((x) => [x.impl_code, x.n]))).toEqual({ G: 1, D: 10, S: 26, P: 4, U: 15 });
    // oil & gas view: 51 assessed + 4 questions not yet assessed (2 new in v04, the new 15.02 and 19.03 of D49)
    // single status scale (the more prudent of the former stage and verdict)
    expect(v.stageCounts).toEqual({ open: 2, candidate_solutions: 33, under_validation: 12, partially_resolved: 4, resolved: 0, X: 4 });
    expect(v.total).toBe(55);
  });

  it("claims no monthly progress for the baseline", () => {
    expect(v.comparisons["First observation"]).toBe(51);
    expect(v.comparisons.Progressed + v.comparisons.Regressed).toBe(0);
  });

  it("regression 07.01 (07.02 before D43): a procedure exists but no route for the full criterion → Open · Accreditation", () => {
    const r = row(v, "07.01");
    expect([r.stage, r.obs?.setting]).toEqual(["open", "Accreditation"]);
    expect(r.obs?.component_verdicts).toEqual({ "07.02": "A2", "07.03": "N1" });
  });

  it("questions under validation are counted by question, with their distinct settings", () => {
    expect(v.fieldwork.questions).toBe(12);
    expect(v.fieldwork.settings.find((x) => x.setting === "LNG cargo")?.codes).toEqual(["01.01", "02.03", "03.01"]);
  });

  it("open questions are listed", () => {
    expect(v.routeUnresolved.sort()).toEqual(["04.03", "07.01"]);
  });
});

describe("December 2026 — synthetic monthly revisit", () => {
  let restrictedId = "";
  beforeAll(async () => {
    await as(U.coordinator, (db) => db.query(`insert into app.review_months(period, status, opened_by) values ($1, 'draft', app.current_user_id())`, [DEC]));
    // progressed: under validation → partially resolved
    await review(U.reviewer, "01.01", { readiness: "partially_resolved", setting: "LNG cargo", change_kind: "no_new_evidence",
      observed_milestone: "SYNTHETIC: cargo ledger completed and inspected", next_milestone: "SYNTHETIC: authority response", sources: "https://example.org/synthetic-1" });
    // stable: candidate solutions → candidate solutions
    await review(U.reviewer, "01.02", { readiness: "candidate_solutions", setting: "Mixed supply", change_kind: "no_new_evidence", observed_milestone: "SYNTHETIC: template circulated" });
    // regressed: candidate solutions → open
    await review(U.reviewer, "01.03", { readiness: "open", setting: "EU reporting", change_kind: "no_new_evidence", movement_note: "SYNTHETIC: procedure withdrawn" });
    // editorial review, same status
    await review(U.reviewer, "02.01", { readiness: "candidate_solutions", setting: "Annex", change_kind: "editorial", movement_note: "SYNTHETIC editorial: annex is guidance, not a procedure" });
    // restricted observation on the Alberta pilot question, visible only to the researcher
    restrictedId = await review(U.researcher, "20.01", { readiness: "partially_resolved", setting: "SYNTHETIC private retrofit site", change_kind: "no_new_evidence",
      sources: "https://example.org/private-pilot", movement_note: "SYNTHETIC private commissioning record" }, "restricted");
    // 02.02 is deliberately left unreviewed
    await as(U.coordinator, (db) => db.query(`update app.review_months set status = 'closed' where period = $1`, [DEC]));
  });

  it("classifies each comparison correctly and keeps the missing review visible", async () => {
    const v = await as(U.coordinator, (db) => monthView(db, DEC));
    expect(row(v, "01.01").comparison).toBe("Progressed");
    expect(row(v, "01.01").prev?.readiness).toBe("under_validation");
    expect(row(v, "01.02").comparison).toBe("Stable");
    expect(row(v, "01.03").comparison).toBe("Regressed");
    expect(row(v, "02.01")).toMatchObject({ comparison: "Stable", editorial: true });
    expect(row(v, "02.02")).toMatchObject({ comparison: "No review", stage: "X", verdict: "NA" });
    expect(v.stageCounts.X).toBe(55 - 4);  // no carry-forward from November
    expect(v.comparisons).toMatchObject({ Progressed: 1, Stable: 2, Regressed: 1 });
    expect(v.assessed).toBe(4);
  });

  it("a hidden assessment cannot be inferred from an X cell or a movement badge", async () => {
    const forCoord = row(await as(U.coordinator, (db) => monthView(db, DEC)), "20.01");
    const forOwner = row(await as(U.researcher, (db) => monthView(db, DEC)), "20.01");
    expect(forOwner).toMatchObject({ stage: "partially_resolved", comparison: "Progressed" });
    expect(forCoord).toMatchObject({ stage: "X", comparison: "No review", obs: null });
    // the same as a question nobody reviewed
    const unreviewed = row(await as(U.coordinator, (db) => monthView(db, DEC)), "02.02");
    expect({ stage: forCoord.stage, verdict: forCoord.verdict, comparison: forCoord.comparison }).toEqual({ stage: unreviewed.stage, verdict: unreviewed.verdict, comparison: unreviewed.comparison });
    expect(JSON.stringify(await as(U.coordinator, (db) => monthView(db, DEC)))).not.toContain("private retrofit");
    expect((await as(U.coordinator, (db) => db.query(`select 1 from app.observations where id = $1`, [restrictedId]))).rowCount).toBe(0);
    for (const who of [U.contributorB, U.admin]) expect((await as(who, (db) => monthView(db, DEC))).rows).toHaveLength(0);
  });

  it("a closed month is frozen; an attributed, dated correction supersedes the record", async () => {
    await expect(review(U.reviewer, "02.02", { readiness: "candidate_solutions", change_kind: "no_new_evidence" })).rejects.toThrow(/closed/);
    await expect(as(U.reviewer, (db) => db.query(`update app.observations set setting = 'x' where period = $1`, [DEC]))).rejects.toThrow(/closed/);
    await as(U.reviewer, async (db) => {
      const sub = await qid(db, "01.03");
      const orig = (await db.query(`select id from app.observations where period = $1 and sub_issue_id = $2 and is_current`, [DEC, sub])).rows[0].id;
      await db.query(`update app.observations set is_current = false where id = $1`, [orig]);
      const id = await createRecord(db, "observations", "team");
      await insertRow(db, "observations", id, { period: DEC, sub_issue_id: sub, readiness: "under_validation", setting: "EU reporting", change_kind: "no_new_evidence",
        sources: "https://example.org/synthetic-3", movement_note: "SYNTHETIC late-found test", corrects_id: orig, correction_reason: "2027-01-03: missed source" });
    });
    const v = await as(U.coordinator, (db) => monthView(db, DEC));
    expect(row(v, "01.03")).toMatchObject({ stage: "under_validation", comparison: "Progressed" });
    expect(row(v, "01.03").obs?.corrects_id).toBeTruthy();
    const hist = await owner((c) => c.query(`select count(*)::int n, count(*) filter (where is_current)::int cur from app.observations o join app.sub_issues s on s.id = o.sub_issue_id where s.code = '01.03' and o.period = $1`, [DEC]));
    expect(hist.rows[0]).toEqual({ n: 2, cur: 1 });
  });

  it("November remains reproducible after December activity", async () => {
    const v = await as(U.coordinator, (db) => monthView(db, NOV));
    expect(v.stageCounts).toEqual({ open: 2, candidate_solutions: 33, under_validation: 12, partially_resolved: 4, resolved: 0, X: 4 });
  });

  it("a closed month cannot be reopened, and only coordinators open months", async () => {
    await expect(as(U.coordinator, (db) => db.query(`update app.review_months set status = 'draft' where period = $1`, [DEC]))).rejects.toThrow(/cannot be reopened/);
    await expect(as(U.reviewer, (db) => db.query(`insert into app.review_months(period) values ('2027-01')`))).rejects.toThrow(/row-level security/);
    expect(await uid(U.coordinator)).toBeTruthy();
  });

  it("comparison rules are pure functions of the two observations", () => {
    const o = (readiness: string | null, kind = "no_new_evidence") => ({ readiness, change_kind: kind }) as never;
    expect(compare(null, o("open")).comparison).toBe("No review");
    expect(compare(o(null), o("open")).comparison).toBe("No review");
    expect(compare(o("open"), null).comparison).toBe("First observation");
    expect(compare(o("open"), o(null)).comparison).toBe("First observation");
    expect(compare(o("under_validation"), o("candidate_solutions")).comparison).toBe("Progressed");
    expect(compare(o("candidate_solutions"), o("candidate_solutions")).comparison).toBe("Stable");
    expect(compare(o("open"), o("resolved")).comparison).toBe("Regressed");
  });
});
