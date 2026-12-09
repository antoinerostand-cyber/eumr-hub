/**
 * Back-planning: for each question, the date by which it must be resolved (earliest linked regulatory deadline minus a
 * margin), the time still needed from its status of the month (default durations per step), and the resulting margin.
 * Undated deadlines are ignored. Same month view as the charts; nothing is stored. No responsible party is inferred.
 */
import type { Db } from "./db";
import { monthView } from "./monthly";
import { PENDING } from "./proposals";

/** Default months to go from a status to the next one. */
export const STEP_MONTHS = { open: 3, candidate_solutions: 6, under_validation: 6, partially_resolved: 3 } as const;
export const STEP_ORDER = ["open", "candidate_solutions", "under_validation", "partially_resolved", "resolved"] as const;
/** Months between "resolved" and the regulatory deadline (time for the actors to apply the solution). */
export const MARGIN_MONTHS = 6;
/** Months of slack below which a question is on the critical path. */
export const CRITICAL_MONTHS = 3;

export type PlanCategory = "late" | "critical" | "on_track" | "resolved" | "no_deadline";
export const CATEGORIES: [PlanCategory, string, string][] = [
  ["late", "Late", "work should already have started: the latest start date is past"],
  ["critical", "Critical path", `not late yet, but work must start within ${CRITICAL_MONTHS} months`],
  ["on_track", "On track", `${CRITICAL_MONTHS} months of margin or more`],
  ["resolved", "Resolved", "nothing left to plan"],
  ["no_deadline", "No deadline", "no regulatory deadline linked"],
];

/** Months still needed from a status ("X" = not reviewed is planned as Open). */
export function remainingMonths(status: string): number {
  const from = status === "X" ? 0 : STEP_ORDER.indexOf(status as (typeof STEP_ORDER)[number]);
  if (from < 0) return remainingMonths("open");
  return STEP_ORDER.slice(from, -1).reduce((n, s) => n + STEP_MONTHS[s as keyof typeof STEP_MONTHS], 0);
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Date shifted by whole months; a month-end date stays a month-end date (31 Dec − 6 months = 30 Jun; 30 Jun − 18 = 31 Dec). */
export function addMonths(d: string, months: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const monthEnd = day === new Date(Date.UTC(y, m, 0)).getUTCDate();
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(monthEnd ? last : Math.min(day, last));
  return iso(target);
}
/** Months from a to b, rounded to the nearest whole month (negative if b is before a). */
export function monthsBetween(a: string, b: string): number {
  const days = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
  return Math.round(days / 30.4375) || 0;
}
/** Reference date of a review month: its last day. */
export const periodEnd = (period: string) => iso(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)));

export type PlanRow = {
  id: string; code: string; title: string; parent: string; parentTitle: string; status: string;
  deadline: { date: string; article: string; obligation: string; short: string; proposed: boolean; others: number } | null;
  needBy: string | null; remaining: number; latestStart: string | null; margin: number | null; category: PlanCategory;
};

export async function backPlanning(db: Db, period: string) {
  const v = await monthView(db, period);
  const ref = periodEnd(period);
  const links = (await db.query<{ sub_issue_id: string; date: string; article: string; obligation: string; short: string; review_status: string }>(
    `select l.sub_issue_id, to_char(d.deadline_date, 'YYYY-MM-DD') as date, d.article, d.obligation, coalesce(d.short_title, d.article) as short, r.review_status
       from app.question_deadlines l join app.records r on r.id = l.id join app.instrument_deadlines d on d.id = l.deadline_id
      where not r.archived and d.deadline_date is not null and l.sub_issue_id = any($1::uuid[]) order by d.deadline_date, d.article`, [v.rows.map((r) => r.id)])).rows;
  const byQ = new Map<string, typeof links>();
  for (const l of links) byQ.set(l.sub_issue_id, [...(byQ.get(l.sub_issue_id) ?? []), l]);
  const rows: PlanRow[] = v.rows.map((r) => {
    const ls = byQ.get(r.id) ?? [];
    const first = ls[0];
    const remaining = remainingMonths(r.stage);
    const base = { id: r.id, code: r.code, title: r.title, parent: r.parent, parentTitle: r.parentTitle, status: r.stage, remaining };
    if (!first) return { ...base, deadline: null, needBy: null, latestStart: null, margin: null, category: r.stage === "resolved" ? "resolved" : "no_deadline" };
    const needBy = addMonths(first.date, -MARGIN_MONTHS);
    const latestStart = addMonths(needBy, -remaining);
    const margin = monthsBetween(ref, latestStart);
    const category: PlanCategory = r.stage === "resolved" ? "resolved" : margin < 0 ? "late" : margin < CRITICAL_MONTHS ? "critical" : "on_track";
    return {
      ...base, needBy, latestStart, margin, category,
      deadline: { date: first.date, article: first.article, obligation: first.obligation, short: first.short, proposed: PENDING.includes(first.review_status), others: ls.length - 1 },
    };
  });
  const order: Record<PlanCategory, number> = { late: 0, critical: 1, on_track: 2, resolved: 3, no_deadline: 4 };
  rows.sort((a, b) => order[a.category] - order[b.category] || (a.margin ?? 0) - (b.margin ?? 0) || a.code.localeCompare(b.code));
  const counts = Object.fromEntries(CATEGORIES.map(([c]) => [c, rows.filter((r) => r.category === c).length])) as Record<PlanCategory, number>;
  return { period, status: v.status, ref, rows, counts, proposedLinks: links.filter((l) => PENDING.includes(l.review_status)).length };
}

export type BackPlanning = Awaited<ReturnType<typeof backPlanning>>;

/** Deadline rows of the timeline: questions grouped by deadline date, then by status (same status = same bar). */
export function timelineGroups(p: BackPlanning) {
  const byDate = new Map<string, { date: string; needBy: string; titles: Set<string>; articles: Set<string>; bars: Map<string, { status: string; statuses: Set<string>; start: string; margin: number; category: PlanCategory; codes: string[] }> }>();
  for (const r of p.rows) {
    if (!r.deadline || r.category === "resolved") continue;
    const g = byDate.get(r.deadline.date) ?? { date: r.deadline.date, needBy: r.needBy!, titles: new Set(), articles: new Set(), bars: new Map() };
    byDate.set(r.deadline.date, g);
    g.titles.add(r.deadline.short);
    g.articles.add(r.deadline.article);
    const key = r.status === "X" ? "open" : r.status;
    const b = g.bars.get(key) ?? { status: key, statuses: new Set<string>(), start: r.latestStart!, margin: r.margin!, category: r.category, codes: [] };
    g.bars.set(key, b);
    b.statuses.add(r.status);
    b.codes.push(r.code);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map((g) => ({
    date: g.date, needBy: g.needBy, title: [...g.titles].join("; "), articles: [...g.articles].sort().join(", ").replaceAll(", Art.", ","),
    bars: [...g.bars.values()].sort((a, b) => a.start.localeCompare(b.start)).map((b) => ({ ...b, statuses: [...b.statuses] })),
  }));
}

/** One-sentence reading of the back-planning, from the same calculation. */
export function planningStory(p: BackPlanning) {
  const groups = timelineGroups(p);
  const late = p.rows.filter((r) => r.category === "late" || r.category === "critical");
  if (!groups.length) return "No question is linked to a regulatory deadline yet.";
  const drivers = groups.filter((g) => g.bars.some((b) => b.category === "late" || b.category === "critical"));
  const others = p.rows.filter((r) => r.category === "on_track").map((r) => r.margin!);
  const head = late.length
    ? `${p.counts.late} question(s) late and ${p.counts.critical} on the critical path in ${p.period}; they depend on ${drivers.map((g) => `${g.title} (due ${g.date})`).join(" and ")}.`
    : `No question is late or on the critical path in ${p.period}.`;
  const tail = others.length ? ` The other ${others.length} questions with a deadline have at least ${Math.min(...others)} months of margin.` : "";
  return head + tail + ` ${p.counts.no_deadline} question(s) have no deadline in the amendment.`;
}
