import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withSystem, withUser } from "./db";
import { sha256 } from "./passwords";

export const SESSION_COOKIE = "eumr_session";

export type Role = "admin" | "coordinator" | "researcher" | "reviewer" | "publisher" | "contributor" | "importer" | "proposer" | "committee";
export type CurrentUser = { id: string; email: string; displayName: string; affiliation: string | null; roles: Role[] };

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const uid = await withSystem(async (db) => {
    const r = await db.query<{ id: string | null }>("select app.session_user_id($1) as id", [sha256(token)]);
    return r.rows[0]?.id ?? null;
  });
  if (!uid) return null;
  return withUser(uid, async (db) => {
    const u = await db.query("select id, email, display_name, affiliation from app.users where id = $1", [uid]);
    if (!u.rowCount) return null;
    const roles = await db.query<{ role: Role }>("select role from app.role_grants where user_id = $1", [uid]);
    const row = u.rows[0];
    return { id: row.id, email: row.email, displayName: row.display_name, affiliation: row.affiliation, roles: roles.rows.map((r) => r.role) };
  });
});

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireRole(role: Role): Promise<CurrentUser> {
  const u = await requireUser();
  if (!u.roles.includes(role)) redirect("/?denied=1");
  return u;
}

export const hasRole = (u: CurrentUser | null, r: Role) => !!u && u.roles.includes(r);
export const canCreate = (u: CurrentUser | null) =>
  !!u && u.roles.some((r) => ["researcher", "coordinator", "reviewer", "publisher", "contributor"].includes(r));

/** Same rules as app.is_committee() and app.can_propose() in the database, which enforces them. */
export const isCommittee = (u: CurrentUser | null) => hasRole(u, "committee") || hasRole(u, "coordinator");
export const canPropose = (u: CurrentUser | null) => hasRole(u, "proposer") || isCommittee(u) || canCreate(u);

/** Simple in-memory login throttle (single-instance prototype; see docs/operations.md). */
const attempts = new Map<string, { n: number; first: number }>();
export function throttle(key: string, max = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || now - a.first > windowMs) {
    attempts.set(key, { n: 1, first: now });
    return true;
  }
  a.n++;
  return a.n <= max;
}
export const clearThrottle = (key: string) => attempts.delete(key);
