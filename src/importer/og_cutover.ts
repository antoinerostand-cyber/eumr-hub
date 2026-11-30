/**
 * Oil & gas ↔ coal cutover, applied when the coal register is committed (idempotent).
 * 1. Items the coal register's Legacy Crosswalk marks as coal-specific are RETIRED from oil & gas: they stay readable
 *    as history (with their November review), but no longer count in oil & gas views, charts or exports of active items.
 * 2. Issues #09 and #22 keep three questions: two replacement questions validated by the owner on 2026-11-30 are added
 *    (new permanent IDs 09.04 and 22.04; 09.03 and 22.02 keep their historical coal meaning and are never recycled).
 * 3. Coal wording is removed from the #09 / #22 texts — only where the text is still exactly the workbook text.
 */
import crypto from "node:crypto";
import type { Client } from "pg";
import type { LogEntry } from "./plan";
import type { CutoverItem } from "./plan_coal";

export const REPLACEMENTS = [
  {
    parent: "09", replaces: "09.03", title: "Independent verification and accreditation equivalence",
    success_criterion: "For one named producer report, show that the third-country verifier's accreditation, independence and verification scope meet Arts 8–9; list gaps.",
  },
  {
    parent: "22", replaces: "22.02", title: "Decommissioned offshore wells and installations",
    success_criterion: "For one jurisdiction, obtain an inventory of decommissioned or abandoned offshore wells and installations with monitoring approach, emissions estimate and responsible party.",
  },
];

export const TEXT_EDITS: { code: string; field: "definition" | "next_test"; from: string; to: string }[] = [
  { code: "09", field: "next_test",
    from: "Build separate article-by-article crosswalks for a Level 5 producer, a non-OGMP operator and a coal producer. List all uncovered assets and exceptions.",
    to: "Build separate article-by-article crosswalks for a Level 5 producer and a non-OGMP operator. List all uncovered assets and exceptions." },
  { code: "22", field: "definition",
    from: "Clarifying responsibilities and implementation arrangements for inactive wells and closed or abandoned mines.",
    to: "Clarifying responsibilities and implementation arrangements for inactive wells and decommissioned oil and gas infrastructure." },
  { code: "22", field: "next_test",
    from: "Obtain one dormant-well inventory and one closed-mine record with assigned duty holder, applicable date, measured emissions and a funded mitigation plan.",
    to: "Obtain one dormant-well inventory with assigned duty holder, applicable date, measured emissions and a funded mitigation plan." },
];

export async function applyCutover(c: Client, items: CutoverItem[], log: LogEntry[], systemUser: string) {
  const L = (severity: LogEntry["severity"], message: string, key?: string) => log.push({ severity, code: "cutover", message, key });
  for (const it of items.filter((i) => i.retire)) {
    const note = `Moved to the Coal workspace (${it.targets ?? "coal questions"}); kept here as history.`;
    if (/^\d{2}$/.test(it.ogId)) {
      const r = await c.query("update app.issues set active = false, retired_note = $2 where code = $1 and workspace = 'og' and active returning id", [it.ogId, note]);
      const q = await c.query("update app.sub_issues set active = false, retired_note = $2 where workspace = 'og' and taxonomy_version = 'v03' and active and parent_issue_id = (select id from app.issues where code = $1 and workspace = 'og') returning code", [it.ogId, note]);
      if (r.rowCount || q.rowCount) L("info", `Oil & gas issue #${it.ogId} retired (moved to coal) with questions ${q.rows.map((x) => x.code).join(", ")}`, it.ogId);
    } else {
      const q = await c.query("update app.sub_issues set active = false, retired_note = $2 where code = $1 and workspace = 'og' and taxonomy_version = 'v03' and active returning code", [it.ogId, note]);
      if (q.rowCount) L("info", `Oil & gas question ${it.ogId} retired (moved to coal: ${it.targets})`, it.ogId);
    }
  }
  // replacement questions (only once the coal-specific question has been retired)
  const groups = (await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')")).rows;
  for (const rep of REPLACEMENTS) {
    const retired = (await c.query("select 1 from app.sub_issues where code = $1 and workspace = 'og' and taxonomy_version = 'v03' and not active", [rep.replaces])).rowCount;
    if (!retired) continue;
    const exists = (await c.query("select 1 from app.sub_issues s join app.issues i on i.id = s.parent_issue_id where i.code = $1 and s.taxonomy_version = 'v03' and s.title = $2", [rep.parent, rep.title])).rowCount;
    if (exists) continue;
    const parent = (await c.query<{ id: string; lead_community_id: string }>("select id, lead_community_id from app.issues where code = $1 and workspace = 'og'", [rep.parent])).rows[0];
    if (!parent) continue;
    const next = (await c.query<{ n: number }>("select coalesce(max(split_part(code, '.', 2)::int), 0) + 1 as n from app.sub_issues where parent_issue_id = $1", [parent.id])).rows[0].n;
    const code = `${rep.parent}.${String(next).padStart(2, "0")}`;
    const id = crypto.randomUUID();
    await c.query("insert into app.records(id, record_type, owner_user_id, created_by, updated_by) values ($1, 'sub_issues', $2, $2, $2)", [id, systemUser]);
    await c.query(`insert into app.sub_issues(id, code, parent_issue_id, lead_community_id, title, success_criterion, taxonomy_version)
      values ($1, $2, $3, $4, $5, $6, 'v03')`, [id, code, parent.id, parent.lead_community_id, rep.title, rep.success_criterion]);
    for (const g of groups) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,$3,$4)", [id, g.id, g.slug === "coordinators" ? 3 : 2, systemUser]);
    L("info", `Oil & gas question ${code} "${rep.title}" added to #${rep.parent} (replaces ${rep.replaces}, moved to coal); not assessed until reviewed`, code);
  }
  for (const e of TEXT_EDITS) {
    const r = await c.query(`update app.issues set ${e.field} = $3 where code = $1 and workspace = 'og' and ${e.field} = $2 returning id`, [e.code, e.from, e.to]);
    // a platform decision: a later re-import of the old workbook must not restore the coal wording
    if (r.rowCount) await c.query("update app.records set locally_modified = true where id = $1", [r.rows[0].id]);
    if (r.rowCount) L("info", `Oil & gas issue #${e.code}: coal wording removed from ${e.field}`, e.code);
  }
}
