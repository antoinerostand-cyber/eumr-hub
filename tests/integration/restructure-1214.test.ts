/** Taxonomy review of 14 Dec 2026 (D52). Applied inside a transaction that is rolled back (dry-run with a check), so the
 * shared test database keeps the taxonomy the other suites expect. Statuses go to a spare month. */
import { describe, expect, it } from "vitest";
import type { Client } from "pg";
import { REMOVED, restructure20261214 } from "../../scripts/restructure-2026-12-14";
import { owner } from "./helpers";

const P = "2027-05";

describe("taxonomy review of 14 Dec 2026 (D52)", () => {
  it("renumbers #07, removes questions and #20, creates 07.01 and 09.03, retitles, sets the statuses; nothing kept on dry-run", async () => {
    const titleBefore = (await owner((c) => c.query(`select title from app.sub_issues where workspace = 'og' and code = '07.01' and taxonomy_version = 'v03'`))).rows[0].title;
    let checked = false;
    const r = await restructure20261214(process.env.DATABASE_OWNER_URL!, false, P, async (c: Client) => {
      const q07 = (await c.query(`select s.code, s.title, r.import_key from app.sub_issues s join app.records r on r.id = s.id
        where s.workspace = 'og' and s.taxonomy_version = 'v03' and s.code like '07.%' order by s.code`)).rows;
      expect(q07.map((x) => x.code)).toEqual(["07.01", "07.02", "07.03"]);
      expect(q07[0].title).toBe("EUMR accreditation programme");
      expect(q07[1].title).toMatch(/ccredit/);          // former 07.01 keeps its own history and workbook key
      expect(q07[1].import_key).toBe("v03|07.01");
      expect(q07[2].import_key).toBe("v03|07.02");
      const gone = await c.query(`select code from app.sub_issues where workspace = 'og' and taxonomy_version = 'v03' and (code = any($1) or code like '20.%')`, [REMOVED]);
      expect(gone.rowCount).toBe(0);
      expect((await c.query(`select 1 from app.issues where workspace = 'og' and code = '20'`)).rowCount).toBe(0);
      expect((await c.query(`select count(*)::int n from app.removed_questions where removed_on = '2026-12-14' and applied_at is not null`)).rows[0].n).toBe(REMOVED.length);
      const t = (code: string) => c.query(`select title from app.sub_issues where workspace = 'og' and code = $1 and taxonomy_version = 'v03'`, [code]).then((x) => x.rows[0]?.title);
      expect(await t("09.03")).toBe("Establish criteria for accreditation by non-European NABs");
      expect(await t("13.02")).toBe("Relevant metrics and comparison with ACER reports");
      expect((await c.query(`select title from app.issues where workspace = 'og' and code = '14'`)).rows[0].title).toBe("Recognition of EUMR compliance methods");
      const st = (await c.query(`select s.code, o.readiness from app.observations o join app.sub_issues s on s.id = o.sub_issue_id where o.period = $1 and o.is_current order by s.code`, [P])).rows;
      expect(Object.fromEntries(st.map((x) => [x.code, x.readiness]))).toEqual({
        "06.01": "partially_resolved", "06.02": "under_validation", "07.01": "open", "09.03": "open",
        "11.01": "partially_resolved", "11.02": "under_validation", "12.02": "under_validation" });
      const dl = await c.query(`select r.review_status from app.question_deadlines l join app.records r on r.id = l.id join app.sub_issues s on s.id = l.sub_issue_id
        join app.instrument_deadlines d on d.id = l.deadline_id where s.code = '10.01' and s.workspace = 'og' and d.article = 'Art. 29(4)'`);
      expect(dl.rows.map((x) => x.review_status)).toContain("approved_workspace");
      // Cheniere evidence follows to 09.03 when the D51 source is present
      const cleanSrc = await c.query(`select 1 from app.records where import_key = 'ind2026|source|og|clean-annual-report-2026-27'`);
      const l0903 = await c.query(`select 1 from app.sub_issue_sources l join app.sub_issues s on s.id = l.sub_issue_id join app.records r on r.id = l.source_id
        where s.code = '09.03' and s.workspace = 'og' and r.import_key = 'ind2026|source|og|clean-annual-report-2026-27'`);
      expect(l0903.rowCount).toBe(cleanSrc.rowCount);
      checked = true;
    });
    expect(checked).toBe(true);
    expect(r.report.some((l) => l.startsWith("renumbered 07.02 → 07.03"))).toBe(true);
    // dry-run: rolled back
    expect((await owner((c) => c.query(`select title from app.sub_issues where workspace = 'og' and code = '07.01' and taxonomy_version = 'v03'`))).rows[0].title).toBe(titleBefore);
    expect((await owner((c) => c.query(`select 1 from app.removed_questions where removed_on = '2026-12-14'`))).rowCount).toBe(0);
  });
});
