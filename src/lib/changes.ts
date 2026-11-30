/**
 * "What changed since <date>": field-level revisions and newly created records, read under RLS
 * (a user only sees changes to records they can read). Workbook imports are excluded unless asked for.
 */
import type { Db } from "./db";

export const IMPORT_USER = "00000000-0000-0000-0000-000000000001";
const HIDDEN = new Set(["fts", "id", "updated_at", "created_at"]);
const TABLE = /^[a-z_][a-z0-9_]*$/;

export type FieldChange = { field: string; before: unknown; after: unknown };
export type ChangeEntry = { kind: "created" | "updated"; at: string; who: string; table: string; recordId: string; label: string; href: string; fields: FieldChange[] };

export function hrefFor(table: string, row: Record<string, unknown>, extra: { subCode?: string | null; version?: string | null } = {}): string {
  const code = row.code as string | undefined;
  switch (table) {
    case "issues": return `/issues/${code}`;
    case "sub_issues": return row.taxonomy_version === "v02" ? `/sub-issues/${code}` : `/questions/${code}`;
    case "sources": return `/evidence/sources/${code}`;
    case "evidence_items": return `/evidence/items/${code}`;
    case "solutions": return `/solutions/${code}`;
    case "pilots": return `/pilots/${code}`;
    case "observations": return extra.subCode ? `/questions/${extra.subCode}?month=${row.period}` : `/monthly/${row.period}`;
    default: return `/records/${row.id}/history`;
  }
}

function labelFor(table: string, row: Record<string, unknown>, subCode?: string | null): string {
  if (table === "observations") return `${row.period} · ${subCode ?? "question"}`;
  const main = (row.code ?? row.name ?? row.title ?? row.claim ?? row.statement) as string | undefined;
  const title = row.code && (row.title ?? row.name) ? ` ${String(row.title ?? row.name).slice(0, 90)}` : "";
  return main ? `${main}${title}` : table.replaceAll("_", " ");
}

export function diff(oldRow: Record<string, unknown> | null, newRow: Record<string, unknown> | null): FieldChange[] {
  return Object.keys(newRow ?? {}).filter((k) => !HIDDEN.has(k) && JSON.stringify(oldRow?.[k]) !== JSON.stringify(newRow?.[k]))
    .map((k) => ({ field: k, before: oldRow?.[k] ?? null, after: newRow?.[k] ?? null }));
}

export async function changesSince(db: Db, since: string, opts: { includeImports?: boolean; limit?: number } = {}): Promise<{ entries: ChangeEntry[]; truncated: boolean }> {
  const limit = opts.limit ?? 500;
  const skipImport = opts.includeImports ? null : IMPORT_USER;
  const subCodes = new Map((await db.query<{ id: string; code: string }>("select id, code from app.sub_issues")).rows.map((r) => [r.id, r.code]));

  const revs = (await db.query(`select v.record_id, v.table_name, v.at, v.old_row, v.new_row, coalesce(u.display_name, 'workbook import') as who
      from app.revisions v left join app.users u on u.id = v.actor_id
      where v.at >= $1::date and ($2::uuid is null or v.actor_id is distinct from $2::uuid) order by v.at desc limit $3`, [since, skipImport, limit + 1])).rows;

  const created = (await db.query(`select r.id, r.record_type, r.created_at, coalesce(u.display_name, 'workbook import') as who
      from app.records r left join app.users u on u.id = r.created_by
      where r.created_at >= $1::date and ($2::uuid is null or r.created_by is distinct from $2::uuid) order by r.created_at desc limit $3`, [since, skipImport, limit + 1])).rows;

  // current content of created records, one query per table (table names come from the records envelope, validated)
  const byTable = new Map<string, string[]>();
  for (const c of created) if (TABLE.test(c.record_type)) byTable.set(c.record_type, [...(byTable.get(c.record_type) ?? []), c.id]);
  const rows = new Map<string, Record<string, unknown>>();
  for (const [t, ids] of byTable) {
    const exists = (await db.query("select 1 from information_schema.tables where table_schema = 'app' and table_name = $1", [t])).rowCount;
    if (!exists) continue;
    for (const r of (await db.query(`select to_jsonb(t) as j from app."${t}" t where id = any($1::uuid[])`, [ids])).rows) rows.set(r.j.id, r.j);
  }

  const entries: ChangeEntry[] = [];
  for (const v of revs.slice(0, limit)) {
    const fields = diff(v.old_row, v.new_row);
    if (!fields.length) continue;
    const sc = subCodes.get(v.new_row?.sub_issue_id) ?? null;
    entries.push({ kind: "updated", at: new Date(v.at).toISOString(), who: v.who, table: v.table_name, recordId: v.record_id, label: labelFor(v.table_name, v.new_row, sc), href: hrefFor(v.table_name, v.new_row, { subCode: sc }), fields });
  }
  for (const c of created.slice(0, limit)) {
    const row = rows.get(c.id);
    if (!row) continue; // record not readable (RLS) or not a content row
    const sc = subCodes.get(row.sub_issue_id as string) ?? null;
    entries.push({ kind: "created", at: new Date(c.created_at).toISOString(), who: c.who, table: c.record_type, recordId: c.id, label: labelFor(c.record_type, row, sc), href: hrefFor(c.record_type, row, { subCode: sc }), fields: [] });
  }
  entries.sort((a, b) => b.at.localeCompare(a.at));
  return { entries, truncated: revs.length > limit || created.length > limit };
}
