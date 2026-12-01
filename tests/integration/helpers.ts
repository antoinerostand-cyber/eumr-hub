import { Client } from "pg";
import { withUser, type Db } from "../../src/lib/db";

export async function owner<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: process.env.DATABASE_OWNER_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

const ids = new Map<string, string>();
export async function uid(email: string): Promise<string> {
  if (!ids.has(email)) {
    const r = await owner((c) => c.query("select id from app.users where lower(email) = lower($1)", [email]));
    if (!r.rowCount) throw new Error(`no user ${email}`);
    ids.set(email, r.rows[0].id);
  }
  return ids.get(email)!;
}

/** Run as a given identity (null = anonymous) through the application role, i.e. under RLS. */
export async function as<T>(email: string | null, fn: (db: Db) => Promise<T>): Promise<T> {
  return withUser(email ? await uid(email) : null, fn);
}

export const U = {
  researcher: "researcher@example.org",
  coordinator: "coordinator@example.org",
  reviewer: "reviewer@example.org",
  publisherA: "publisher@example.org",
  publisherB: "publisher2@example.org",
  contributorA: "contributor.a@example.org",
  contributorB: "contributor.b@example.org",
  colleagueA: "colleague.a@example.org",
  admin: "admin@example.org",
  reader: "reader@example.org",
};
