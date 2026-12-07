import { describe, expect, it } from "vitest";
import { changesSince } from "../../src/lib/changes";
import { ENTITIES } from "../../src/lib/entities";
import { as, U } from "./helpers";

const today = new Date().toISOString().slice(0, 10);

describe("changes since a date and editable active questions", () => {
  it("lists a platform edit of an active question with before/after, without workbook imports", async () => {
    const original = (await as(U.coordinator, (db) => db.query(`select success_criterion from app.sub_issues where code = '06.01' and taxonomy_version = 'v03'`))).rows[0].success_criterion;
    await as(U.coordinator, (db) => db.query(`update app.sub_issues set success_criterion = 'SYNTHETIC edited criterion' where code = '06.01' and taxonomy_version = 'v03'`));
    const { entries } = await as(U.researcher, (db) => changesSince(db, today));
    const e = entries.find((x) => x.kind === "updated" && x.label.startsWith("06.01"));
    expect(e).toBeTruthy();
    expect(e!.href).toBe("/questions/06.01");
    expect(e!.fields.find((f) => f.field === "success_criterion")?.after).toBe("SYNTHETIC edited criterion");
    expect(entries.every((x) => x.who !== "workbook import")).toBe(true);
    const withImports = await as(U.researcher, (db) => changesSince(db, today, { includeImports: true }));
    expect(withImports.entries.length).toBeGreaterThan(entries.length);
    // put the workbook value back (other suites re-import the workbook and expect no difference)
    await as(U.coordinator, (db) => db.query(`update app.sub_issues set success_criterion = $1 where code = '06.01' and taxonomy_version = 'v03'`, [original]));
  });

  it("shows nothing to an account that cannot read the records", async () => {
    const { entries } = await as(U.contributorB, (db) => changesSince(db, today, { includeImports: true }));
    expect(entries.filter((e) => ["issues", "sub_issues", "observations"].includes(e.table))).toHaveLength(0);
  });

  it("the question form edits v03 fields; the historical form points to /sub-issues", () => {
    const q = ENTITIES.question;
    expect(q.path("07.03")).toBe("/questions/07.03");
    expect(ENTITIES.sub_issue.path("07.03")).toBe("/sub-issues/07.03");
    expect(q.fields.map((f) => f.name)).toEqual(expect.arrayContaining(["title", "success_criterion", "full_test_code", "assessment_text", "source_urls"]));
  });
});
