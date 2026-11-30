"use server";
/**
 * Monthly revisit workflow. Authorisation is enforced in the database (RLS, role checks, closed-month guard);
 * these actions validate input and record who did what.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { switchWorkspace, withUser, type Db } from "@/lib/db";
import { isPeriod, observationsFor } from "@/lib/monthly";
import { createRecord, insertRow, safeError, type Sharing } from "@/lib/records";
import { mergeVerdicts } from "@/importer/plan_v04";

const str = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.trim() : ""; };
const back = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params).toString()}`;
const KINDS = ["no_new_evidence", "event", "editorial"];

async function activeQuestion(db: Db, code: string) {
  const q = (await db.query<{ id: string; workspace: string }>(`select id, workspace from app.sub_issues where code = $1 and taxonomy_version = app.active_taxonomy() and active`, [code])).rows[0] ?? null;
  if (q) await switchWorkspace(db, q.workspace); // the month and its comparison belong to the question's workspace
  return q;
}

async function codes(db: Db, vocab: string) {
  return new Set((await db.query<{ code: string }>(`select code from app.vocab_terms where vocab = $1`, [vocab])).rows.map((r) => r.code));
}

export async function openMonth(form: FormData) {
  const user = await requireUser();
  const period = str(form, "period");
  if (!isPeriod(period)) redirect(back("/monthly", { error: "Use the format YYYY-MM." }));
  try {
    await withUser(user.id, (db) => db.query("insert into app.review_months(workspace, period, status, opened_by, note) values (app.current_ws(), $1, 'draft', app.current_user_id(), $2)", [period, str(form, "note") || null]));
  } catch (e) {
    redirect(back("/monthly", { error: safeError(e) === "This link or record already exists." ? `Month ${period} already exists.` : "Only coordinators can open a review month." }));
  }
  redirect(`/monthly/${period}`);
}

export async function closeMonth(form: FormData) {
  const user = await requireUser();
  const period = str(form, "period");
  if (!isPeriod(period)) redirect("/monthly");
  let msg = "";
  try {
    msg = await withUser(user.id, async (db) => {
      const total = Number((await db.query(`select count(*) from app.sub_issues where taxonomy_version = app.active_taxonomy() and workspace = app.current_ws() and active`)).rows[0].count);
      const reviewed = [...(await observationsFor(db, period)).values()].filter((o) => o.impl_code !== "X").length;
      if (reviewed < total && str(form, "confirm_partial") !== "yes") return `Only ${reviewed}/${total} questions reviewed. Tick “close with partial coverage” to confirm.`;
      const r = await db.query(`update app.review_months set status = 'closed', note = coalesce(note, '') || $2 where period = $1 and workspace = app.current_ws() and status = 'draft'`,
        [period, reviewed < total ? ` Closed with partial coverage (${reviewed}/${total}).` : ""]);
      return r.rowCount ? "" : "Only coordinators can close a month.";
    });
  } catch (e) {
    msg = safeError(e);
  }
  if (msg) redirect(back(`/monthly/${period}`, { error: msg }));
  revalidatePath("/", "layout");
  redirect(back(`/monthly/${period}`, { saved: "closed" }));
}

/** Parse the review form; returns values or an error message. */
async function parseObservation(db: Db, form: FormData, components: string[]) {
  const impl = str(form, "impl_code");
  const kind = str(form, "change_kind");
  const stages = await codes(db, "impl_stage");
  const verdicts = await codes(db, "full_test");
  if (!stages.has(impl)) return { error: "Choose an implementation stage." };
  if (impl !== "X" && !KINDS.includes(kind)) return { error: "Say what the review found: no new evidence, a new event, or an editorial reclassification." };
  let verdict = str(form, "full_test_code") || "NA";
  let componentVerdicts: Record<string, string> | null = null;
  if (components.length > 1) {
    componentVerdicts = Object.fromEntries(components.map((c) => [c, str(form, `comp_${c}`) || "NA"]));
    if (Object.values(componentVerdicts).some((x) => !verdicts.has(x))) return { error: "Invalid component verdict." };
    verdict = mergeVerdicts(Object.values(componentVerdicts)); // lower supported verdict; unassessed component → NA
  }
  if (!verdicts.has(verdict)) return { error: "Invalid full-test verdict." };
  const eventDate = str(form, "event_date");
  const sources = str(form, "sources");
  const note = str(form, "movement_note");
  if (kind === "event" && (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !sources || !note)) return { error: "A new event needs its date, a source and a short description of what happened." };
  if (kind === "editorial" && !note) return { error: "Explain the editorial reclassification in the movement note." };
  const owner = str(form, "owner_user_id");
  const reviewDate = str(form, "review_date") || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewDate)) return { error: "Review date must be YYYY-MM-DD." };
  return {
    values: {
      impl_code: impl, change_kind: impl === "X" ? "no_new_evidence" : kind, full_test_code: impl === "X" ? "NA" : verdict,
      component_verdicts: componentVerdicts ? JSON.stringify(componentVerdicts) : null,
      setting: str(form, "setting") || null, observed_milestone: str(form, "observed_milestone") || null, next_milestone: str(form, "next_milestone") || null,
      evidence_basis: str(form, "evidence_basis") || null, regulatory_status_text: str(form, "regulatory_status_text") || null, sources: sources || null,
      review_date: reviewDate, movement_note: note || null, event_date: kind === "event" ? eventDate : null,
      owner_user_id: /^[0-9a-f-]{36}$/.test(owner) ? owner : null,
    },
  };
}

async function componentCodes(db: Db, subIssueId: string) {
  return (await db.query<{ code: string }>(`select a.code from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id where l.active_sub_issue_id = $1 order by a.code`, [subIssueId])).rows.map((r) => r.code);
}

export async function saveObservation(form: FormData) {
  const user = await requireUser();
  const period = str(form, "period"), code = str(form, "code");
  const here = `/monthly/${period}/${code}`;
  if (!isPeriod(period)) redirect("/monthly");
  let err = "";
  try {
    err = await withUser(user.id, async (db) => {
      const q = await activeQuestion(db, code);
      if (!q) return "Question not available.";
      const month = (await db.query<{ status: string }>(`select status from app.review_months where period = $1 and workspace = app.current_ws()`, [period])).rows[0];
      if (!month) return "This month has not been opened.";
      if (month.status === "closed") return "This month is closed; record a dated correction instead.";
      const parsed = await parseObservation(db, form, await componentCodes(db, q.id));
      if ("error" in parsed) return parsed.error!;
      const existing = (await observationsFor(db, period)).get(q.id);
      if (existing) {
        const cols = Object.keys(parsed.values);
        const r = await db.query(`update app.observations set ${cols.map((c, i) => `"${c}" = $${i + 2}`).join(", ")} where id = $1`, [existing.id, ...cols.map((c) => (parsed.values as Record<string, unknown>)[c])]);
        return r.rowCount ? "" : "You are not authorised to edit this review.";
      }
      const sharing: Sharing = str(form, "_sharing") === "restricted" ? "restricted" : "team";
      const id = await createRecord(db, "observations", sharing);
      await insertRow(db, "observations", id, { period, sub_issue_id: q.id, ...parsed.values });
      return "";
    });
  } catch (e) {
    const m = safeError(e);
    err = m === "This link or record already exists." ? "A review for this question and month is already held by another reviewer." : m;
  }
  if (err) redirect(back(here, { error: err }));
  revalidatePath("/", "layout");
  redirect(back(`/monthly/${period}`, { saved: code }));
}

export async function correctObservation(form: FormData) {
  const user = await requireUser();
  const period = str(form, "period"), code = str(form, "code");
  const here = `/monthly/${period}/${code}`;
  const reason = str(form, "correction_reason");
  if (!reason) redirect(back(here, { error: "A correction needs a dated reason." }));
  let err = "";
  try {
    err = await withUser(user.id, async (db) => {
      const q = await activeQuestion(db, code);
      if (!q) return "Question not available.";
      const original = (await observationsFor(db, period)).get(q.id);
      if (!original) return "There is no review for this question in the closed month, so there is nothing to correct.";
      const parsed = await parseObservation(db, form, await componentCodes(db, q.id));
      if ("error" in parsed) return parsed.error!;
      const r = await db.query(`update app.observations set is_current = false where id = $1`, [original.id]);
      if (!r.rowCount) return "You are not authorised to correct this review.";
      const id = await createRecord(db, "observations", "team");
      await insertRow(db, "observations", id, {
        period, sub_issue_id: q.id, ...parsed.values, corrects_id: original.id,
        correction_reason: `${new Date().toISOString().slice(0, 10)}: ${reason}`,
      });
      return "";
    });
  } catch (e) {
    err = safeError(e);
  }
  if (err) redirect(back(here, { error: err }));
  revalidatePath("/", "layout");
  redirect(back(`/questions/${code}`, { month: period, saved: "1" }));
}
