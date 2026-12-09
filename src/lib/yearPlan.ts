/**
 * Year plan (D44): the back-planning of a review month cut into dated steps, then read for one calendar year —
 * what must be launched each quarter, by kind of action, and which pilots are missing.
 * Same inputs as the back-planning (status of the month, earliest linked deadline, default step durations); nothing stored.
 * Steps of a question still on time are placed as late as possible (ending on the resolve-by date); steps of a question
 * whose latest start has passed are placed as early as possible (from the later of the day after the review month and
 * 1 January of the year) and flagged when they end after the resolve-by date.
 */
import type { Db } from "./db";
import { addMonths, backPlanning, STEP_MONTHS, STEP_ORDER, type BackPlanning } from "./planning";

export { ROUTES, routeLabel } from "./routes";
/** Default year: the year after the review month when that month is in the last quarter, otherwise its own year. */
export const defaultYear = (period: string) => Number(period.slice(0, 4)) + (Number(period.slice(5, 7)) >= 10 ? 1 : 0);
const PILOT_ROUTES = ["to_confirm", "pilot_test"];

export type ActionKind = "find_solution" | "validate" | "demonstrate" | "accept";
/** The four kinds of action, in step order; the label of "validate" depends on the question's validation route. */
export const ACTIONS: [ActionKind, string, string][] = [
  ["find_solution", "Find a solution", "Open → Candidate solutions: identify or draft a candidate solution"],
  ["validate", "Launch validation (pilot, test or act)", "Candidate solutions → Under validation: start the pilot, test or regulatory step that will validate it"],
  ["demonstrate", "Obtain a demonstrated result", "Under validation → Partially resolved: a result demonstrated on a real case"],
  ["accept", "Have it accepted", "Partially resolved → Resolved: acceptance by the competent authority"],
];
const KIND: Record<string, ActionKind> = { open: "find_solution", candidate_solutions: "validate", under_validation: "demonstrate", partially_resolved: "accept" };
const VALIDATE_LABEL: Record<string, string> = {
  to_confirm: "Launch a pilot or test (route to confirm)", pilot_test: "Launch a pilot or test", commission_act: "Obtain the Commission act",
  commission_guidance: "Obtain Commission guidance", authority_decision: "Obtain an authority decision", standard: "Develop a standard or methodology", other: "Launch the validation",
};
export function actionLabel(kind: ActionKind, route: string) {
  return kind === "validate" ? VALIDATE_LABEL[route] ?? VALIDATE_LABEL.other : ACTIONS.find(([k]) => k === kind)![1];
}

export type PlanStep = {
  code: string; title: string; parent: string; parentTitle: string; status: string; from: string; to: string; kind: ActionKind; label: string;
  start: string; end: string; needBy: string; deadline: string; article: string; late: boolean; asap: boolean;
  route: string; pilots: string[]; missingPilot: boolean;
};

const quarterOf = (d: string) => Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1;
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Dated steps of every question with a deadline that is not resolved (all years). */
export function planSteps(p: BackPlanning, year: number, info: Map<string, { route: string; pilots: string[] }>): PlanStep[] {
  const floor = [nextDay(p.ref), `${year}-01-01`].sort()[1];
  const out: PlanStep[] = [];
  for (const r of p.rows) {
    if (!r.needBy || !r.deadline || !r.latestStart || r.category === "resolved") continue;
    const from = r.status === "X" ? 0 : Math.max(0, STEP_ORDER.indexOf(r.status as (typeof STEP_ORDER)[number]));
    const asap = r.latestStart < floor;
    const q = info.get(r.id) ?? { route: "to_confirm", pilots: [] };
    let start = asap ? floor : r.latestStart;
    for (let i = from; i < STEP_ORDER.length - 1; i++) {
      const s = STEP_ORDER[i];
      const end = addMonths(start, STEP_MONTHS[s as keyof typeof STEP_MONTHS]);
      const kind = KIND[s];
      out.push({
        code: r.code, title: r.title, parent: r.parent, parentTitle: r.parentTitle, status: r.status, from: s, to: STEP_ORDER[i + 1], kind, label: actionLabel(kind, q.route),
        start, end, needBy: r.needBy, deadline: r.deadline.date, article: r.deadline.article, late: end > r.needBy, asap,
        route: q.route, pilots: q.pilots, missingPilot: kind === "validate" && PILOT_ROUTES.includes(q.route) && !q.pilots.length,
      });
      start = end;
    }
  }
  return out;
}

export async function yearPlan(db: Db, period: string, year: number) {
  const p = await backPlanning(db, period);
  const ids = p.rows.map((r) => r.id);
  // validation route and linked pilots (directly or through a legacy predecessor), archived links excluded
  const rows = (await db.query<{ id: string; route: string; pilots: string[] }>(
    `select s.id, s.validation_route as route,
            coalesce(array_agg(distinct pi.code order by pi.code) filter (where pi.code is not null), '{}') as pilots
       from app.sub_issues s
       left join app.sub_issue_lineage x on x.active_sub_issue_id = s.id
       left join app.pilot_questions l on l.sub_issue_id in (s.id, x.legacy_sub_issue_id)
         and not exists (select 1 from app.records r where r.id = l.id and r.archived)
       left join app.pilots pi on pi.id = l.pilot_id
      where s.id = any($1::uuid[]) group by s.id, s.validation_route`, [ids])).rows;
  const info = new Map(rows.map((r) => [r.id, { route: r.route, pilots: r.pilots }]));
  const all = planSteps(p, year, info);
  const yStart = `${year}-01-01`, yEnd = `${year + 1}-01-01`;
  const inYear = all.filter((s) => s.start < yEnd && s.end > yStart);
  const quarters = [1, 2, 3, 4].map((n) => {
    const launch = inYear.filter((s) => s.start >= yStart && s.start < yEnd && quarterOf(s.start) === n);
    const dueQ = p.rows.filter((r) => r.needBy && r.category !== "resolved" && r.needBy.startsWith(`${year}-`) && quarterOf(r.needBy) === n);
    return {
      n, label: `Q${n} ${year}`,
      byKind: ACTIONS.map(([k, label]) => ({ kind: k, label, steps: launch.filter((s) => s.kind === k).sort((a, b) => a.start.localeCompare(b.start) || a.code.localeCompare(b.code)) })),
      launches: launch.length,
      due: dueQ.map((r) => ({ code: r.code, title: r.title, needBy: r.needBy!, late: all.some((s) => s.code === r.code && s.late) })),
    };
  });
  const validations = inYear.filter((s) => s.kind === "validate");
  const codes = [...new Set(inYear.map((s) => s.code))];
  const gantt = codes.map((code) => {
    const steps = inYear.filter((s) => s.code === code);
    return { code, title: steps[0].title, parent: steps[0].parent, parentTitle: steps[0].parentTitle, status: steps[0].status, needBy: steps[0].needBy, deadline: steps[0].deadline, article: steps[0].article, asap: steps[0].asap, steps };
  }).sort((a, b) => a.code.localeCompare(b.code)); // grouped by issue (codes start with the issue code)
  return {
    period, year, ref: p.ref, status: p.status, quarters, gantt,
    missingPilots: validations.filter((s) => s.missingPilot).sort((a, b) => a.start.slice(0, 4).localeCompare(b.start.slice(0, 4)) || quarterOf(a.start) - quarterOf(b.start) || a.code.localeCompare(b.code)),
    toConfirm: [...new Set(validations.filter((s) => s.route === "to_confirm").map((s) => s.code))],
    lateQuestions: [...new Set(inYear.filter((s) => s.late).map((s) => s.code))],
    noDeadline: p.counts.no_deadline,
    steps: inYear,
  };
}

export type YearPlan = Awaited<ReturnType<typeof yearPlan>>;
