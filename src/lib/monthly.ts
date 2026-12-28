/**
 * ONE calculation path for the monthly implementation view (screen, narrative, print/PDF, CSV/XLSX).
 * Runs under RLS: an observation the viewer may not read is indistinguishable from "not reviewed",
 * so neither an X cell nor a movement badge can reveal a hidden assessment.
 */
import type { Db } from "./db";

/** The single scale shown to users (validated readiness scale); "X" = no review this month (Not assessed). */
export const STAGES = ["open", "candidate_solutions", "under_validation", "partially_resolved", "resolved"] as const;
export const VERDICTS = ["N1", "A2", "T3", "D4", "E5"] as const; // stored, no longer shown
export const RANK: Record<string, number> = { open: 1, candidate_solutions: 2, under_validation: 3, partially_resolved: 4, resolved: 5 };
export type Comparison = "No review" | "First observation" | "Progressed" | "Stable" | "Regressed";
export const COMPARISONS: Comparison[] = ["Progressed", "Stable", "Regressed", "First observation", "No review"];

export type Term = { code: string; label: string; fill: string; text: string; definition: string | null };
export type Observation = {
  id: string; period: string; impl_code: string; setting: string | null; observed_milestone: string | null; next_milestone: string | null;
  full_test_code: string; readiness: string | null; component_verdicts: Record<string, string> | null; evidence_basis: string | null; regulatory_status_text: string | null;
  sources: string | null; review_date: string | null; movement_note: string | null; change_kind: string; event_date: string | null;
  owner_text: string | null; owner_name: string | null; reviewer_name: string | null; corrects_id: string | null; correction_reason: string | null;
};
export type MonthRow = {
  id: string; code: string; title: string; criterion: string | null; parent: string; parentTitle: string; community: string; communityCode: string;
  obs: Observation | null; prev: Observation | null; stage: string; verdict: string; comparison: Comparison; editorial: boolean;
  /** Draft month only: latest earlier observation shown for a question not yet reviewed this month (D47). */
  carried: Observation | null;
  openCondition: boolean; routeUnresolved: boolean;
};
export type MonthView = Awaited<ReturnType<typeof monthView>>;

export const prevPeriod = (p: string) => {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const isPeriod = (p: string | undefined | null): p is string => !!p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);

export const statusOf = (o: Observation | null) => (o && o.readiness ? o.readiness : "X");

/** Month-on-month comparison on the single scale. */
export function compare(obs: Observation | null, prev: Observation | null): { comparison: Comparison; editorial: boolean } {
  const cur = statusOf(obs), before = statusOf(prev);
  if (cur === "X") return { comparison: "No review", editorial: false };
  const editorial = obs!.change_kind === "editorial";
  if (before === "X") return { comparison: "First observation", editorial };
  const d = RANK[cur] - RANK[before];
  return { comparison: d > 0 ? "Progressed" : d < 0 ? "Regressed" : "Stable", editorial };
}

/** Terms of the single scale (labels, colours, definitions); "X" = Not assessed. */
export async function stageTerms(db: Db) {
  const r = await db.query<{ vocab: string; code: string; label: string; fill: string; text_color: string; definition: string | null }>(
    `select vocab, code, label, fill, text_color, definition from app.vocab_terms where vocab in ('readiness','full_test') order by vocab, sort_order`);
  const pick = (v: string) => r.rows.filter((t) => t.vocab === v).map((t) => ({ code: t.code, label: t.label, fill: t.fill, text: t.text_color, definition: t.definition }));
  const readiness = pick("readiness");
  const x = readiness.find((t) => t.code === "not_assessed");
  const stages = [...readiness.filter((t) => t.code !== "not_assessed"), { ...(x ?? { label: "Not assessed", fill: "#E6E9ED", text: "#34404B", definition: "No review this month." }), code: "X" }];
  return { stages: stages as Term[], verdicts: pick("full_test") as Term[] };
}

export async function listMonths(db: Db) {
  return (await db.query<{ period: string; status: string; note: string | null; closed_at: Date | null }>(
    `select period, status, note, closed_at from app.review_months where workspace = app.current_ws() order by period desc`)).rows;
}

/** Latest closed month (default view); reviewers may select a draft month explicitly. */
export async function defaultMonth(db: Db): Promise<string | null> {
  const r = await db.query<{ period: string }>(`select period from app.review_months where workspace = app.current_ws() and status = 'closed' order by period desc limit 1`);
  return r.rows[0]?.period ?? null;
}

const OBS_COLS = `o.id, o.period, o.impl_code, o.readiness, o.setting, o.observed_milestone, o.next_milestone, o.full_test_code, o.component_verdicts, o.evidence_basis,
  o.regulatory_status_text, o.sources, to_char(o.review_date, 'YYYY-MM-DD') as review_date, o.movement_note, o.change_kind,
  to_char(o.event_date, 'YYYY-MM-DD') as event_date, o.owner_text, ou.display_name as owner_name, ru.display_name as reviewer_name, o.corrects_id, o.correction_reason`;

export async function observationsFor(db: Db, period: string) {
  const r = await db.query<Observation & { sub_issue_id: string }>(
    `select o.sub_issue_id, ${OBS_COLS} from app.observations o left join app.users ou on ou.id = o.owner_user_id left join app.users ru on ru.id = o.reviewer_id
     where o.period = $1 and o.is_current and o.workspace = app.current_ws()`, [period]);
  return new Map(r.rows.map((o) => [o.sub_issue_id, o]));
}

export async function questionHistory(db: Db, subIssueId: string) {
  return (await db.query<Observation & { is_current: boolean; recorded_at: Date }>(
    `select ${OBS_COLS}, o.is_current, rec.created_at as recorded_at from app.observations o join app.records rec on rec.id = o.id
     left join app.users ou on ou.id = o.owner_user_id left join app.users ru on ru.id = o.reviewer_id
     where o.sub_issue_id = $1 order by o.period desc, rec.created_at desc`, [subIssueId])).rows;
}

/** Latest current observation of each question before a period (used for draft months, D47). */
export async function latestBefore(db: Db, period: string) {
  const r = await db.query<Observation & { sub_issue_id: string }>(
    `select distinct on (o.sub_issue_id) o.sub_issue_id, ${OBS_COLS} from app.observations o left join app.users ou on ou.id = o.owner_user_id left join app.users ru on ru.id = o.reviewer_id
     where o.period < $1 and o.is_current and o.readiness is not null and o.workspace = app.current_ws() order by o.sub_issue_id, o.period desc`, [period]);
  return new Map(r.rows.map((o) => [o.sub_issue_id, o]));
}

export async function monthView(db: Db, period: string) {
  const prevP = prevPeriod(period);
  const [qs, cur, prev, month, prevMonth] = await Promise.all([
    db.query<{ id: string; code: string; title: string; success_criterion: string | null; parent: string; parent_title: string; community: string; community_code: string }>(
      `select s.id, s.code, s.title, s.success_criterion, i.code as parent, i.title as parent_title, c.name as community, c.code as community_code
       from app.sub_issues s join app.issues i on i.id = s.parent_issue_id join app.communities c on c.id = i.lead_community_id
       where s.taxonomy_version = app.active_taxonomy() and s.workspace = app.current_ws() and s.active order by c.name, i.code, s.code`),
    observationsFor(db, period),
    observationsFor(db, prevP),
    db.query<{ status: string }>(`select status from app.review_months where period = $1 and workspace = app.current_ws()`, [period]),
    db.query<{ status: string }>(`select status from app.review_months where period = $1 and workspace = app.current_ws()`, [prevP]),
  ]);
  // a month being reviewed (draft) shows, for a question not yet reviewed, its latest earlier status, marked as such;
  // a closed month never carries anything forward (unreviewed = Not assessed)
  const draft = month.rows[0]?.status === "draft";
  const earlier = draft ? await latestBefore(db, period) : new Map<string, Observation>();
  const rows: MonthRow[] = qs.rows.map((q) => {
    const obs = cur.get(q.id) ?? null;
    const p = prev.get(q.id) ?? null;
    const { comparison, editorial } = compare(obs, p);
    const carried = !obs || statusOf(obs) === "X" ? earlier.get(q.id) ?? null : null;
    const stage = carried ? statusOf(carried) : statusOf(obs);
    const verdict = obs && stage !== "X" ? obs.full_test_code : "NA";
    return {
      id: q.id, code: q.code, title: q.title, criterion: q.success_criterion, parent: q.parent, parentTitle: q.parent_title,
      community: q.community, communityCode: q.community_code, obs, prev: p, stage, verdict, comparison, editorial, carried,
      openCondition: false, routeUnresolved: stage === "open",
    };
  });
  const count = (f: (r: MonthRow) => boolean) => rows.filter(f).length;
  const stageCounts = Object.fromEntries([...STAGES, "X"].map((s) => [s, count((r) => r.stage === s)])) as Record<string, number>;
  const verdictCounts = Object.fromEntries([...VERDICTS, "NA"].map((v) => [v, count((r) => r.verdict === v)])) as Record<string, number>;
  const assessed = count((r) => !r.carried && r.stage !== "X");
  const carriedCount = count((r) => !!r.carried);
  const carriedFrom = [...new Set(rows.filter((r) => r.carried).map((r) => r.carried!.period))].sort();
  const inProgress = rows.filter((r) => r.stage === "under_validation");
  const settings = (list: MonthRow[]) => {
    const m = new Map<string, string[]>();
    for (const r of list) {
      const k = (r.obs?.setting ?? "unspecified").trim();
      m.set(k, [...(m.get(k) ?? []), r.code]);
    }
    return [...m].map(([setting, codes]) => ({ setting, codes }));
  };
  return {
    period, prevPeriod: prevP, status: month.rows[0]?.status ?? null, prevStatus: prevMonth.rows[0]?.status ?? null,
    rows, stageCounts, verdictCounts, total: rows.length, assessed, carriedCount, carriedFrom,
    comparisons: Object.fromEntries(COMPARISONS.map((c) => [c, count((r) => r.comparison === c)])) as Record<Comparison, number>,
    editorialCount: count((r) => r.editorial),
    /** Fieldwork: distinct questions vs distinct pilots/settings, never conflated */
    fieldwork: { questions: inProgress.length, settings: settings(inProgress) },
    routeUnresolved: rows.filter((r) => r.routeUnresolved).map((r) => r.code),
    openCondition: rows.filter((r) => r.openCondition).map((r) => r.code),
  };
}

/** Narrative sentences derived from the same MonthView (no other source). */
export function monthStory(v: MonthView, label: (code: string) => string) {
  const s = v.stageCounts;
  const moved = v.rows.filter((r) => r.comparison === "Progressed" || r.comparison === "Regressed");
  const c = v.comparisons;
  return {
    map: (v.carriedCount
      ? `${v.period} (review in progress): ${v.assessed} of ${v.total} questions reviewed so far; the other ${v.carriedCount} show their latest earlier status (${v.carriedFrom.join(", ")})${s.X ? `, ${s.X} have none` : ""}. Status:`
      : `${v.period}: ${v.assessed} of ${v.total} questions reviewed${s.X ? ` (${s.X} not assessed)` : ""}.`) + ` ${s.resolved} resolved, ${s.partially_resolved} partially resolved, ${s.under_validation} under validation, ${s.candidate_solutions} with candidate solutions and ${s.open} open.`
      + (v.status && v.prevStatus ? ` Compared with ${v.prevPeriod}: ${c.Progressed} progressed, ${c.Stable} stable, ${c.Regressed} regressed${c["First observation"] ? `, ${c["First observation"]} first observation(s)` : ""}.` : ` ${v.prevPeriod} has no review on record, so no month-on-month movement is claimed.`),
    community: `Distribution of the ${v.assessed} reviewed questions by lead community; questions not reviewed this month (${s.X}) are shown separately.`,
    fieldwork: v.fieldwork.questions
      ? `${v.fieldwork.questions} question(s) are under validation, in ${v.fieldwork.settings.length} distinct setting(s): ${v.fieldwork.settings.map((x) => `${x.setting} (${x.codes.join(", ")})`).join("; ")}.`
      : "No question is under validation this month.",
    gaps: v.status && v.prevStatus
      ? `Since ${v.prevPeriod}: ${c.Progressed} question(s) progressed, ${c.Regressed} regressed, ${c.Stable} unchanged, ${c["No review"]} not reviewed this month.`
      : `${v.prevPeriod} has no review on record: movement starts with the next month.`,
    moved: moved.map((r) => `${r.code}: ${label(statusOf(r.prev))} → ${label(r.stage)}`),
  };
}

/** Draft months: the people who review, and the committee that settles proposals before the month is closed. */
export const seesDrafts = (roles: string[]) => roles.some((r) => ["reviewer", "researcher", "coordinator", "committee"].includes(r));

/** Month shown to a viewer: an explicitly requested month (drafts only for reviewers), else the latest closed month. */
export async function resolveMonth(db: Db, requested: string | undefined, roles: string[]): Promise<{ period: string | null; months: Awaited<ReturnType<typeof listMonths>>; canSeeDraft: boolean }> {
  const months = await listMonths(db);
  const canSeeDraft = seesDrafts(roles);
  const visible = months.filter((m) => m.status === "closed" || canSeeDraft);
  if (isPeriod(requested) && visible.some((m) => m.period === requested)) return { period: requested, months: visible, canSeeDraft };
  return { period: (await defaultMonth(db)) ?? visible[0]?.period ?? null, months: visible, canSeeDraft };
}
