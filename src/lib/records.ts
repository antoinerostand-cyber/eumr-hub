import crypto from "node:crypto";
import type { Db } from "./db";
import type { EntitySpec } from "./entities";

export type Sharing = "team" | "restricted";

/**
 * Creates a record envelope owned by the current user and applies the chosen sharing.
 * "team": Core research team may edit, coordinators manage. "restricted": owner only until explicit grants.
 */
export async function createRecord(db: Db, recordType: string, sharing: Sharing): Promise<string> {
  // No RETURNING: the SELECT policy cannot see a row inserted by the same statement.
  const id = crypto.randomUUID();
  await db.query("insert into app.records(id, record_type, owner_user_id, access_level) values ($1, $2, app.current_user_id(), $3)", [
    id, recordType, sharing === "team" ? "internal" : "restricted",
  ]);
  if (sharing === "team") {
    await db.query(
      `insert into app.record_permissions(record_id, group_id, level, granted_by)
       select $1, g.id, case g.slug when 'coordinators' then 3 else 2 end, app.current_user_id()
       from app.groups g where g.slug in ('core-research-team','coordinators')`,
      [id],
    );
  }
  return id;
}

export async function allocateCode(db: Db, spec: EntitySpec, values: Record<string, unknown>): Promise<string> {
  if (spec.code === "issue") return (await db.query<{ c: string }>("select app.next_issue_code(app.current_ws()) as c")).rows[0].c;
  if (spec.code === "sub_issue") return (await db.query<{ c: string }>("select app.next_sub_issue_code($1) as c", [values.parent_issue_id])).rows[0].c;
  const { prefix, width, sep } = spec.code;
  return (await db.query<{ c: string }>("select app.next_code($1,$2,$3) as c", [prefix, width, sep])).rows[0].c;
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error("unsafe identifier");
  return `"${s}"`;
};

export async function insertRow(db: Db, table: string, id: string, values: Record<string, unknown>) {
  const cols = Object.keys(values);
  await db.query(
    `insert into app.${ident(table)} (id${cols.map((c) => "," + ident(c)).join("")}) values ($1${cols.map((_, i) => `,$${i + 2}`).join("")})`,
    [id, ...cols.map((c) => values[c])],
  );
}

export async function updateRow(db: Db, table: string, id: string, values: Record<string, unknown>): Promise<number> {
  const cols = Object.keys(values);
  if (!cols.length) return 1;
  const r = await db.query(`update app.${ident(table)} set ${cols.map((c, i) => `${ident(c)} = $${i + 2}`).join(", ")} where id = $1`, [id, ...cols.map((c) => values[c])]);
  return r.rowCount ?? 0;
}

/** Postgres error → safe, generic user message (never echo DB details that could reveal hidden records). */
export function safeError(e: unknown): string {
  const code = (e as { code?: string }).code;
  if (code === "23505") return "This link or record already exists.";
  if (code === "42501") return "You are not authorised to perform this action.";
  if (code === "23514") return "A value failed validation.";
  if (code === "EUM01") return (e as Error).message; // rule of the change-proposal functions, written for the user
  if (code === "23503") return "A referenced record is not available.";
  const msg = (e as Error).message ?? "";
  if (/manage permission|not authorised|role required|two distinct|derived-publication|append-only|immutable|publication state/i.test(msg)) return msg.replace(/^.*?ERROR:\s*/, "");
  console.error("[action error]", code ?? "", msg.slice(0, 200));
  return "The action could not be completed.";
}
