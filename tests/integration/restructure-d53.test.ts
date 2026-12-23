/**
 * Issues #15, #16 and #19 restructured (D53, owner decision of 23 Dec 2026). The test database replays the owner's history:
 * the former questions are imported first, then migration 026 and the script remove them and create the new ones.
 */
import { describe, expect, it } from "vitest";
import { runImport } from "../../src/importer/apply";
import { restructure151619 } from "../../scripts/restructure-15-16-19-2026-12";
import { WORKBOOK_V04 } from "../setup/testdb";
import { owner } from "./helpers";

const questions = () => owner(async (c) => (await c.query<{ code: string; title: string; validation_route: string; criterion: string; obs: number; sources: string }>(
  `select s.code, s.title, s.validation_route, s.success_criterion criterion,
          (select count(*)::int from app.observations o where o.sub_issue_id = s.id) obs,
          (select string_agg(src.code, ',' order by src.code) from app.sub_issue_sources l join app.sources src on src.id = l.source_id where l.sub_issue_id = s.id) sources
     from app.sub_issues s join app.issues i on i.id = s.parent_issue_id
    where s.workspace = 'og' and s.taxonomy_version = 'v03' and s.active and i.code in ('15', '16', '19') order by s.code`)).rows);

describe("issues #15, #16 and #19 restructured (D53)", () => {
  it("renames the issues and questions; #15 keeps two questions, 15.02 and 19.03 are new questions without history", async () => {
    const issues = await owner(async (c) => (await c.query("select code, title from app.issues where workspace = 'og' and code in ('15','16','19') order by code")).rows);
    expect(issues.map((i) => i.title)).toEqual(["Non-EU country-level MRV equivalence", "Member State implementation and enforcement", "Registries to transfer information from producers to importers"]);
    const q = await questions();
    expect(q.map((x) => [x.code, x.title])).toEqual([
      ["15.01", "Evidence and procedure for country-level MRV equivalence"],
      ["15.02", "Criteria for robust equivalent verification"],
      ["16.01", "Competent authorities in each Member State: roles, powers and resources"],
      ["16.02", "Penalty legislation in each Member State and transition period for each requirement"],
      ["16.03", "Coordination and consistency for equal treatment in all Member States"],
      ["19.01", "Data structures aligned with EUMR requirements"],
      ["19.02", "A single certificate attached to every volume imported into the EU"],
      ["19.03", "Public list of registries recognised for EUMR compliance"],
    ]);
    const by = Object.fromEntries(q.map((x) => [x.code, x]));
    expect([by["15.02"].obs, by["19.03"].obs, by["15.02"].sources, by["19.03"].sources]).toEqual([0, 0, null, null]);
    expect(by["15.01"].obs).toBeGreaterThan(0); // keeps its November review
    expect(by["15.01"].criterion).toContain("(formerly 15.02)");
    expect(by["15.01"].sources).toContain("R11"); // moved from the former 15.02 (R43 too, unless the proposals test removed it)
    expect([by["15.01"].validation_route, by["15.02"].validation_route, by["19.03"].validation_route]).toEqual(["commission_act", "commission_act", "to_confirm"]);
  });

  it("proposes the Commission act and deadline links of the new questions", async () => {
    const acts = await owner(async (c) => (await c.query(`select i.code act, s.code q, r.review_status from app.instrument_questions l join app.legal_instruments i on i.id = l.instrument_id
      join app.sub_issues s on s.id = l.sub_issue_id join app.records r on r.id = l.id where s.code in ('15.01','15.02','19.01','19.02','19.03') and s.workspace = 'og' order by 1, 2`)).rows);
    expect(acts.map((a) => `${a.act}:${a.q}`)).toEqual(["IA-003:19.01", "IA-003:19.02", "IA-004:15.02", "IA-005:15.01"]);
    const dl = await owner(async (c) => (await c.query(`select s.code q, d.article, r.review_status from app.question_deadlines l join app.instrument_deadlines d on d.id = l.deadline_id
      join app.sub_issues s on s.id = l.sub_issue_id join app.records r on r.id = l.id where s.code in ('15.01','15.02','19.03') and s.workspace = 'og' order by 1`)).rows);
    expect(dl.map((d) => `${d.q}:${d.article}:${d.review_status}`)).toEqual(["15.01:Art. 28(6):submitted", "15.02:Art. 28(5):submitted", "19.03:Art. 28(1):submitted"]);
  });

  it("is idempotent, and re-importing the v04 workbook does not bring the former questions back", async () => {
    const before = await questions();
    const again = await restructure151619(process.env.DATABASE_OWNER_URL!, true);
    expect(again.report.filter((l) => !l.startsWith("kept"))).toEqual([]);
    const re = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: process.env.DATABASE_OWNER_URL!, operator: "test" });
    expect(re.errors).toBe(0);
    expect(await questions()).toEqual(before);
  });
});
