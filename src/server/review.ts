"use server";
/**
 * Review of proposals: approve (review status → Approved) or remove (links deleted, records archived). Audited.
 * Nobody approves what they created themselves; only reviewers and coordinators decide.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withUser, type Db } from "@/lib/db";
import { safeError } from "@/lib/records";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ids = (form: FormData) => form.getAll("id").map(String).flatMap((v) => v.split(",")).filter((v) => UUID.test(v));
const back = (form: FormData, msg: Record<string, string>) => {
  const ret = String(form.get("_return") ?? "/review/proposals");
  const path = ret.startsWith("/review/proposals") ? ret.split("#")[0] : "/review/proposals";
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}${new URLSearchParams(msg).toString()}`;
};

async function guard(roles: string[]) {
  if (!roles.some((r) => ["coordinator", "reviewer"].includes(r))) throw Object.assign(new Error("role"), { userMessage: "Only reviewers and coordinators can decide on proposals." });
}

export async function approveProposals(form: FormData) {
  const user = await requireUser();
  const list = ids(form);
  let msg: Record<string, string>;
  try {
    await guard(user.roles);
    const n = await withUser(user.id, async (db) => {
      // a new solution's source links are approved with it
      const extra = (await db.query<{ id: string }>(`select l.id from app.solution_sources l where l.solution_id = any($1::uuid[])`, [list])).rows.map((r) => r.id);
      const r = await db.query(`update app.records set review_status = 'approved_workspace', updated_by = app.current_user_id()
        where id = any($1::uuid[]) and app.can_edit(id) and created_by is distinct from app.current_user_id()`, [[...list, ...extra]]);
      await db.query("select app.log_event('review.approve', 'proposals', null, jsonb_build_object('count', $1::int))", [r.rowCount ?? 0]);
      return r.rowCount ?? 0;
    });
    msg = n ? { saved: `${n}` } : { error: "Nothing approved (not authorised, or you created these records yourself)." };
  } catch (e) {
    msg = { error: (e as { userMessage?: string }).userMessage ?? safeError(e) };
  }
  revalidatePath("/", "layout");
  redirect(back(form, msg));
}

async function removeOne(db: Db, kind: string, id: string): Promise<number> {
  if (kind === "solution_link") return (await db.query("delete from app.solution_issue_links where id = $1", [id])).rowCount ?? 0;
  if (kind === "deadline_link") return (await db.query("delete from app.question_deadlines where id = $1", [id])).rowCount ?? 0;
  if (kind === "pilot_link") return (await db.query("delete from app.pilot_questions where id = $1", [id])).rowCount ?? 0;
  if (kind === "evidence") {
    await db.query("delete from app.evidence_links where evidence_id = $1", [id]);
    return (await db.query("update app.records set archived = true, review_status = 'rejected' where id = $1 and app.can_edit(id)", [id])).rowCount ?? 0;
  }
  if (kind === "solution") {
    await db.query("delete from app.solution_issue_links where solution_id = $1 and sub_issue_id is not null", [id]);
    await db.query("delete from app.solution_sources where solution_id = $1", [id]);
    return (await db.query("update app.records set archived = true, review_status = 'rejected' where id = $1 and app.can_edit(id)", [id])).rowCount ?? 0;
  }
  return 0;
}

export async function removeProposal(form: FormData) {
  const user = await requireUser();
  const kind = String(form.get("kind") ?? "");
  const id = ids(form)[0];
  let msg: Record<string, string>;
  try {
    await guard(user.roles);
    if (!id) throw Object.assign(new Error("id"), { userMessage: "Nothing selected." });
    const n = await withUser(user.id, async (db) => {
      await db.query("select app.log_event('review.remove', $1, $2)", [kind, id]);
      return removeOne(db, kind, id);
    });
    msg = n ? { removed: "1" } : { error: "Not removed (not authorised)." };
  } catch (e) {
    msg = { error: (e as { userMessage?: string }).userMessage ?? safeError(e) };
  }
  revalidatePath("/", "layout");
  redirect(back(form, msg));
}
