"use server";
/** Change proposals: submit, withdraw, decide, calendar. Rights and rules are enforced by the database functions (migration 027). */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withUser, type Db } from "@/lib/db";
import { isPeriod } from "@/lib/monthly";
import { safeError } from "@/lib/records";

const str = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.trim() : ""; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const to = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params).toString()}`;

/** Runs a database call as the user; returns an error message for the page, or null. */
async function attempt(fn: (db: Db) => Promise<unknown>): Promise<string | null> {
  const user = await requireUser();
  try {
    await withUser(user.id, fn);
    return null;
  } catch (e) {
    return safeError(e);
  }
}

export type SubmitState = { error: string } | null;
/** Returns the error to the form instead of redirecting, so that a refused proposal does not lose the text typed. */
export async function submitProposal(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  const id = str(form, "target");
  if (!UUID.test(id)) return { error: "This question or issue is not available." };
  let code = "";
  const error = await attempt(async (db) => {
    code = (await db.query<{ c: string }>("select app.submit_proposal($1,$2,$3,$4,$5,$6,$7,$8) as c",
      [str(form, "kind"), id, str(form, "field"), str(form, "value"), str(form, "rationale"), str(form, "sources"), str(form, "interest"), str(form, "minor") === "yes"])).rows[0].c;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(to("/proposals", { sent: code }));
}

export async function withdrawProposal(form: FormData) {
  const id = str(form, "id");
  const error = UUID.test(id) ? await attempt((db) => db.query("select app.withdraw_proposal($1)", [id])) : "Nothing selected.";
  revalidatePath("/", "layout");
  redirect(to("/proposals", error ? { error } : { withdrawn: "1" }));
}

export type DecideState = { error: string } | null;
export async function decideProposal(_prev: DecideState, form: FormData): Promise<DecideState> {
  const id = str(form, "id"), period = str(form, "period"), decision = str(form, "decision");
  if (!UUID.test(id) || !isPeriod(period)) return { error: "Nothing selected." };
  const merge = form.getAll("merge").map(String).filter((x) => UUID.test(x));
  const error = await attempt((db) => db.query("select app.decide_proposal($1,$2,$3,$4,$5,$6,$7::uuid[],$8)",
    [id, period, decision, str(form, "reason"), str(form, "final") || null, str(form, "expected"), decision === "accept" ? merge : [], str(form, "fast_track") === "yes"]));
  revalidatePath("/", "layout");
  if (error) return { error };
  redirect(to("/committee", { month: period, done: decision }));
}

export async function markProposalDone(form: FormData) {
  const id = str(form, "id"), period = str(form, "period");
  const error = UUID.test(id) ? await attempt((db) => db.query("select app.mark_proposal_done($1)", [id])) : "Nothing selected.";
  revalidatePath("/", "layout");
  redirect(to("/committee", { month: period, ...(error ? { error } : { done: "carried" }) }));
}

/** Meeting date and deadline of a review month; without a deadline, seven days before the meeting. */
export async function setCommitteeDates(form: FormData) {
  const period = str(form, "period"), meeting = str(form, "meeting");
  let deadline = str(form, "deadline");
  if (!isPeriod(period)) redirect("/committee");
  if ((meeting && !isDate(meeting)) || (deadline && !isDate(deadline))) redirect(to("/committee", { month: period, error: "Dates must be YYYY-MM-DD." }));
  if (meeting && !deadline) deadline = new Date(Date.parse(meeting) - 7 * 86400000).toISOString().slice(0, 10);
  if (meeting && deadline > meeting) redirect(to("/committee", { month: period, error: "The deadline must be on or before the meeting." }));
  let n = 0;
  const error = await attempt(async (db) => {
    n = (await db.query(`update app.review_months set committee_date = $2, proposals_deadline = $3 where period = $1 and workspace = app.current_ws() and status = 'draft'`,
      [period, meeting || null, deadline || null])).rowCount ?? 0;
  });
  revalidatePath("/", "layout");
  redirect(to("/committee", { month: period, ...(error || !n ? { error: error ?? "Only coordinators can set the dates of an open month." } : { done: "dates" }) }));
}

export async function giveOpinion(form: FormData) {
  const id = str(form, "id"), period = str(form, "period");
  const error = UUID.test(id) ? await attempt((db) => db.query("select app.give_opinion($1,$2,$3)", [id, str(form, "stance"), str(form, "comment")])) : "Nothing selected.";
  revalidatePath("/", "layout");
  redirect(to("/committee", { month: period, ...(error ? { error } : { done: "opinion" }) }));
}
