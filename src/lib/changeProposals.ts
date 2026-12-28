/**
 * Change proposals (D54): anyone allowed to propose suggests a new value for one field of a question or an issue;
 * the committee gives its opinion and a coordinator records the decisions before the month is closed. Everything is read under RLS (authors see their
 * own proposals, the committee sees all those on content it may read); writes go through database functions only.
 */
import crypto from "node:crypto";
import type { Db } from "./db";
import type { Term } from "./monthly";
import { ROUTES } from "./routes";

export type TargetKind = "question" | "issue";
/** Same lists as app.proposal_fields() (checked by a test). */
export const PROPOSAL_FIELDS: Record<TargetKind, [string, string][]> = {
  question: [
    ["readiness", "Status of the question"], ["title", "Question title"], ["success_criterion", "Success criterion"],
    ["assessment_text", "Assessment and remaining evidence"], ["evidence_basis", "Evidence quality / basis"],
    ["regulatory_status_text", "Regulatory status (recorded)"], ["potential_contributors", "Potential contributors"],
    ["validation_route", "Validation route"], ["other", "Other suggestion (new source, solution, question…)"],
  ],
  issue: [
    ["title", "Issue title"], ["definition", "Definition"], ["why_it_matters", "Why it matters"],
    ["evidence_narrative", "Evidence and candidate approaches"], ["unproven", "What remains unproven"],
    ["next_test", "Next evidence / validation test"], ["assessment_scope", "Assessment scope"],
    ["other", "Other suggestion (new source, solution, question…)"],
  ],
};
export const fieldLabel = (kind: string, field: string) => PROPOSAL_FIELDS[kind as TargetKind]?.find(([f]) => f === field)?.[1] ?? field;
/** Fields whose value is chosen from a list; the others are free text. */
export const isChoice = (field: string) => field === "readiness" || field === "validation_route";
export const choicesFor = (field: string, stages: Term[]): [string, string][] =>
  field === "readiness" ? stages.filter((s) => s.code !== "X").map((s) => [s.code, s.label]) : field === "validation_route" ? ROUTES : [];
export const showValue = (field: string, value: string | null, stages: Term[]) =>
  value && isChoice(field) ? choicesFor(field, stages).find(([c]) => c === value)?.[1] ?? value : value;
export const targetHref = (kind: string, code: string) => (kind === "issue" ? `/issues/${code}` : `/questions/${code}`);
export const fingerprint = (value: string | null) => crypto.createHash("md5").update(value ?? "").digest("hex");

export type Decision = {
  id: string; period: string; decision: "accepted" | "amended" | "merged" | "rejected" | "deferred"; reason: string; final_value: string | null; before_value: string | null;
  fast_track: boolean; own_proposal: boolean; decided_at: string; decided_by: string | null; done: boolean;
};
export type Opinion = { member_id: string; member: string | null; stance: "for" | "against" | "unsure"; comment: string | null };
export type ChangeProposal = {
  id: string; code: string; workspace: string; kind: TargetKind; targetId: string | null; targetCode: string; targetTitle: string; field: string;
  base_value: string | null; proposed_value: string; rationale: string; sources: string | null; interest: string | null; minor: boolean;
  status: "pending" | "accepted" | "merged" | "rejected" | "withdrawn"; author_id: string; author: string | null; submitted: string; decisions: Decision[]; opinions: Opinion[];
};

const SELECT = `select p.id, p.code, p.workspace, case when p.issue_id is not null or p.target_code !~ '\\.' then 'issue' else 'question' end as kind,
    coalesce(p.question_id, p.issue_id) as "targetId", coalesce(q.code, i.code, p.target_code) as "targetCode", coalesce(q.title, i.title, p.target_title) as "targetTitle",
    p.field, p.base_value, p.proposed_value, p.rationale, p.sources, p.interest, p.minor, p.status, p.author_id, u.display_name as author,
    to_char(p.created_at at time zone 'Europe/Paris', 'YYYY-MM-DD') as submitted,
    coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'period', d.period, 'decision', d.decision, 'reason', d.reason, 'final_value', d.final_value, 'before_value', d.before_value,
        'fast_track', d.fast_track, 'own_proposal', d.own_proposal, 'decided_at', to_char(d.decided_at at time zone 'Europe/Paris', 'YYYY-MM-DD'), 'decided_by', du.display_name, 'done', d.done_at is not null) order by d.decided_at)
      from app.proposal_decisions d left join app.users du on du.id = d.decided_by where d.proposal_id = p.id), '[]') as decisions,
    coalesce((select jsonb_agg(jsonb_build_object('member_id', x.member_id, 'member', xu.display_name, 'stance', x.stance, 'comment', x.comment) order by xu.display_name)
      from app.proposal_opinions x left join app.users xu on xu.id = x.member_id where x.proposal_id = p.id), '[]') as opinions
  from app.change_proposals p left join app.users u on u.id = p.author_id
  left join app.sub_issues q on q.id = p.question_id left join app.issues i on i.id = p.issue_id`;

export async function myProposals(db: Db): Promise<ChangeProposal[]> {
  return (await db.query<ChangeProposal>(`${SELECT} where p.author_id = app.current_user_id() order by p.created_at desc`)).rows;
}

/** Pending proposals on a question or issue that the caller may see. */
export async function pendingOn(db: Db, targetId: string): Promise<number> {
  return (await db.query<{ n: number }>(`select count(*)::int as n from app.change_proposals where status = 'pending' and $1::uuid in (question_id, issue_id)`, [targetId])).rows[0].n;
}

export type CommitteeMonth = { period: string; status: string; deadline: string | null; meeting: string | null };
export async function committeeMonths(db: Db): Promise<CommitteeMonth[]> {
  return (await db.query<CommitteeMonth>(`select period, status, to_char(proposals_deadline, 'YYYY-MM-DD') as deadline, to_char(committee_date, 'YYYY-MM-DD') as meeting
    from app.review_months where workspace = app.current_ws() order by period`)).rows;
}

/** Next meeting still to come, announced to the people who propose. */
export async function nextMeeting(db: Db): Promise<CommitteeMonth | null> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  return (await committeeMonths(db)).find((m) => m.status === "draft" && !!m.meeting && m.meeting >= today) ?? null;
}

/**
 * The proposals of a review month, as the committee sees them.
 * pile = to decide (submitted by the deadline, not postponed); minor = corrections a coordinator may settle at once;
 * late = received after the deadline, so for the next month; settled = decided in this month.
 */
export async function monthPile(db: Db, period: string) {
  const month = (await committeeMonths(db)).find((m) => m.period === period) ?? null;
  const all = (await db.query<ChangeProposal>(`${SELECT} where p.workspace = app.current_ws() and (p.status = 'pending'
      or exists (select 1 from app.proposal_decisions d where d.proposal_id = p.id and d.period = $1)) order by "targetCode", p.field, p.created_at`, [period])).rows;
  const postponed = (p: ChangeProposal) => p.decisions.some((d) => d.decision === "deferred" && d.period >= period);
  const open = month?.status === "draft" ? all.filter((p) => p.status === "pending") : [];
  const inTime = (p: ChangeProposal) => p.minor || !month?.deadline || p.submitted <= month.deadline;
  return {
    month,
    pile: open.filter((p) => !postponed(p) && inTime(p)),
    late: open.filter((p) => !postponed(p) && !inTime(p)),
    postponed: all.filter((p) => p.status === "pending" && p.decisions.some((d) => d.decision === "deferred" && d.period === period)),
    settled: all.filter((p) => p.status !== "pending" && p.status !== "withdrawn" && p.decisions.some((d) => d.period === period && d.decision !== "deferred")),
  };
}

export async function currentValue(db: Db, kind: TargetKind, id: string | null, field: string, period: string | null = null): Promise<string | null> {
  if (!id) return null;
  return (await db.query<{ v: string | null }>("select app.proposal_current($1, $2, $3, $4) as v", [kind === "question" ? id : null, kind === "issue" ? id : null, field, period])).rows[0].v;
}

/** Stack: the proposals on one field of one question or issue, with its current value. */
export type Stack = { key: string; kind: TargetKind; code: string; title: string; field: string; current: string | null; items: ChangeProposal[] };
export async function stacks(db: Db, items: ChangeProposal[], period: string): Promise<Stack[]> {
  const out = new Map<string, Stack>();
  for (const p of items) {
    const key = `${p.targetId ?? p.targetCode}|${p.field}`;
    const s = out.get(key) ?? { key, kind: p.kind, code: p.targetCode, title: p.targetTitle, field: p.field, current: await currentValue(db, p.kind, p.targetId, p.field, period), items: [] };
    s.items.push(p);
    out.set(key, s);
  }
  return [...out.values()];
}

export type MonthChange = { kind: TargetKind; code: string; title: string; field: string; before_value: string | null; final_value: string; reason: string; minor: boolean; merged: number; done: boolean };
/** Accepted changes of a month for the monthly report (no author, no refused proposal). */
export async function monthDecisions(db: Db, period: string): Promise<MonthChange[]> {
  return (await db.query<MonthChange>("select * from app.month_decisions($1)", [period])).rows;
}

export type DiffPart = { t: "same" | "add" | "del"; s: string };
/** Word-level differences between two texts (longest common subsequence); null when the texts are too long to compare. */
export function wordDiff(a: string, b: string): DiffPart[] | null {
  const x = a.replace(/\r\n/g, "\n").match(/\s+|[^\s]+/g) ?? [], y = b.replace(/\r\n/g, "\n").match(/\s+|[^\s]+/g) ?? [];
  if (x.length * y.length > 4_000_000) return null;
  const w = y.length + 1, l = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) l[i * w + j] = x[i] === y[j] ? l[(i + 1) * w + j + 1] + 1 : Math.max(l[(i + 1) * w + j], l[i * w + j + 1]);
  const out: DiffPart[] = [];
  const push = (t: DiffPart["t"], s: string) => { const last = out[out.length - 1]; if (last?.t === t) last.s += s; else out.push({ t, s }); };
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { push("same", x[i]); i++; j++; }
    else if (i < x.length && (j >= y.length || l[(i + 1) * w + j] >= l[i * w + j + 1])) push("del", x[i++]);
    else push("add", y[j++]);
  }
  return out;
}
