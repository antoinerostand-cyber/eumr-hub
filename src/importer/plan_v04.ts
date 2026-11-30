/**
 * v04 monthly-tracker profile.
 * - Baseline Sub Issues (69, taxonomy v02) are imported as the historical/legacy questions (same keys as before).
 * - Sub Issues (66, taxonomy v03) are the active questions; Review Crosswalk links each legacy ID to one active ID.
 * - Monthly Guide / Status Key are the authoritative code dictionaries (labels, colours).
 * - Monthly History holds period-specific observations ("2026-11|07.02").
 * - Monthly Detail / Monthly Map are reference outputs: their CACHED values are compared with the app's own results.
 */
import { parseReadiness, parseStatus, splitList } from "./parse";
import type { LogEntry, Planned, Severity } from "./plan";
import type { RawRow, SheetData, WorkbookData } from "./read";

export const SOURCE_TO_TARGET: Record<string, string> = {}; // reserved for future sheet aliases

/** v04 column → canonical (v1) column name, per sheet. */
const COLUMN_ALIASES: Record<string, Record<string, string>> = {
  "Issue Register": {
    "Original issue title": "Issue title", "Original definition": "Definition", "Impact 1–4 (baseline)": "Impact 1–4",
    "Effort 1–4 (baseline)": "Effort 1–4", "27 Nov issue-level readiness (historical)": "Provisional readiness",
    "18 Nov evidence state": "Evidence state", "18 Nov evidence collected": "Evidence and candidate approaches",
    "Next evidence to collect": "Next evidence to collect / validation test", "Baseline source IDs": "Source IDs",
  },
  Sources: { "Date / version": "Publication date / edition" },
  "Baseline Sub Issues": { "Proposed sub-issue": "Sub-issue", "Proposed validation test / success criterion": "Validation test / success criterion" },
};

export function detectProfile(wb: WorkbookData): "v1" | "v04" {
  return wb.sheets.has("Monthly History") && wb.sheets.has("Baseline Sub Issues") ? "v04" : "v1";
}

function renameColumns(s: SheetData, aliases: Record<string, string> = {}): SheetData {
  const ren = (h: string) => aliases[h] ?? h;
  return {
    ...s,
    headers: s.headers.map(ren),
    rows: s.rows.map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [ren(k), v])) })),
  };
}

/** Present the v04 workbook to the shared planner: legacy questions under "Sub Issues", active ones under "Active Sub Issues". */
export function adaptV04(wb: WorkbookData): WorkbookData {
  const sheets = new Map<string, SheetData>();
  for (const [name, s] of wb.sheets) {
    if (name === "Sub Issues") sheets.set("Active Sub Issues", { ...s, name: "Active Sub Issues" });
    else if (name === "Baseline Sub Issues") sheets.set("Sub Issues", { ...renameColumns(s, COLUMN_ALIASES[name]), name: "Sub Issues" });
    else sheets.set(name, renameColumns(s, COLUMN_ALIASES[name]));
  }
  return { ...wb, sheets };
}

export type VocabTerm = { vocab: string; code: string; label: string; fill: string | null; text_color: string | null; definition: string | null; sort_order: number };
export type V04Meta = { months: string[]; monthStatus: Record<string, "draft" | "closed">; vocabTerms: VocabTerm[]; reconciliation: string[] };

const VERDICT_ORDER = ["N1", "A2", "T3", "D4", "E5"];
/** Merge rule: lower assessed verdict; any unassessed required component → NA. */
export function mergeVerdicts(codes: string[]): string {
  if (!codes.length || codes.some((c) => !VERDICT_ORDER.includes(c))) return "NA";
  return codes.reduce((a, b) => (VERDICT_ORDER.indexOf(b) < VERDICT_ORDER.indexOf(a) ? b : a));
}

export function parsePeriodKey(key: string): { period: string; code: string } | null {
  const m = String(key).trim().match(/^(\d{4})-(\d{2})\|(\d{2}\.\d{2})$/);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { period: `${m[1]}-${m[2]}`, code: m[3] };
}

function changeKindFromNote(note: string | null): string {
  const n = (note ?? "").trim().toLowerCase();
  if (n === "" || n === "baseline") return "baseline";
  if (n.startsWith("no new evidence")) return "no_new_evidence";
  if (n.startsWith("editorial")) return "editorial";
  return "event";
}

const isoDate = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10); // Excel serial
  const s = String(v).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

export function buildV04Extras(
  wbRaw: WorkbookData,
  wb: WorkbookData,
  plan: Planned[],
  log: LogEntry[],
  ctx: { issueCodes: string[]; issueCommunity: Map<string, string>; communityCode: (raw: string | null, at: RawRow) => string | null },
): V04Meta {
  const L = (severity: Severity, code: string, message: string, at?: RawRow, key?: string) => log.push({ severity, code, message, sheet: at?.sheet, row: at?.row, key });
  const rows = (n: string) => wb.sheets.get(n)?.rows ?? [];
  const S = (r: RawRow, h: string) => (r.values[h] == null ? null : String(r.values[h]));
  const reconciliation: string[] = [];

  // ---------------------------------------------------------------- dictionaries
  const vocabTerms: VocabTerm[] = [];
  rows("Monthly Guide").forEach((r, k) => {
    const code = S(r, "Code");
    if (!code || !/^[A-Z]$/.test(code)) return; // the guide also contains operating instructions below the table
    vocabTerms.push({ vocab: "impl_stage", code, label: S(r, "Label") ?? code, fill: S(r, "Fill"), text_color: S(r, "Text"), definition: S(r, "What earns this status"), sort_order: k + 1 });
  });
  rows("Status Key").forEach((r, k) => {
    const code = S(r, "Code");
    if (!code) return;
    vocabTerms.push({ vocab: "full_test", code: String(code), label: S(r, "Display label") ?? code, fill: S(r, "Fill HEX"), text_color: S(r, "Text HEX"), definition: S(r, "Decision rule"), sort_order: k });
  });
  const implCodes = new Set(vocabTerms.filter((t) => t.vocab === "impl_stage").map((t) => t.code));
  const verdictCodes = new Set(vocabTerms.filter((t) => t.vocab === "full_test").map((t) => t.code));
  if (implCodes.size !== 7) L("error", "dictionary", `Monthly Guide: expected 7 implementation codes, found ${implCodes.size}`);
  if (verdictCodes.size !== 6 || !verdictCodes.has("NA")) L("error", "dictionary", `Status Key: expected 6 verdict codes including the literal "NA", found ${[...verdictCodes].join(",")}`);
  L("info", "dictionary", `Implementation stages ${[...implCodes].join("/")}; full-test verdicts ${[...verdictCodes].join("/")} (NA kept as text)`);

  // ---------------------------------------------------------------- active questions (v03)
  const active = new Map<string, RawRow>();
  const retiredCodes = new Set<string>(); // questions moved to another workspace (platform export "Status" column)
  for (const r of rows("Active Sub Issues")) {
    const code = S(r, "Sub-issue ID");
    if (!code) { L("error", "missing_required", "Active sub-issue without ID; quarantined", r); continue; }
    if (active.has(code)) { L("error", "duplicate_id", `Active sub-issue ${code} duplicated; quarantined`, r, code); continue; }
    const parent = S(r, "Issue ID");
    if (!parent || !ctx.issueCodes.includes(parent)) { L("error", "invalid_parent", `Active sub-issue ${code}: parent "${parent}" not found`, r, code); continue; }
    if (!code.startsWith(parent + ".")) L("warning", "id_parent_mismatch", `Active sub-issue ${code} does not belong to parent ${parent}`, r, code);
    const verdict = S(r, "Status code");
    if (verdict && !verdictCodes.has(verdict)) L("error", "unknown_code", `Active sub-issue ${code}: verdict "${verdict}" not in Status Key`, r, code);
    const comm = ctx.communityCode(S(r, "Lead community"), r);
    if (comm && comm !== ctx.issueCommunity.get(parent)) L("warning", "community_mismatch", `Active sub-issue ${code}: community differs from parent ${parent}`, r, code);
    active.set(code, r);
    plan.push({
      type: "sub_issues", key: `v03|${code}`, sheet: "Sub Issues", row: r.row, raw: r.values,
      refs: { parent_issue_id: ["issues", parent], ...(comm ? { lead_community_id: ["communities", comm] as [string, string] } : {}) },
      values: {
        code, title: S(r, "Sub-issue"), success_criterion: S(r, "Success criterion"), taxonomy_version: "v03",
        full_test_code: verdict, evidence_basis: S(r, "Evidence quality / basis"), regulatory_status_text: S(r, "Regulatory status (recorded)"),
        assessment_text: S(r, "Assessment and remaining evidence"), source_urls: S(r, "Review source URLs"), legacy_ids_raw: S(r, "Legacy sub-issue IDs"),
        review_date: isoDate(r.values["Review date"]), potential_contributors: S(r, "Potential contributors"),
        readiness: "not_assessed", maturity: "not_assessed", regulatory_status: "not_assessed", evidence_quality: [],
        ...(parseStatus("Status" in r.values ? S(r, "Status") : undefined) ?? {}),
      },
    });
    if (/^retired/i.test(S(r, "Status") ?? "")) retiredCodes.add(code);
    // link active questions to registered sources by exact URL (unmatched URLs stay as text)
    for (const url of splitList(S(r, "Review source URLs"), /\n/)) {
      const src = plan.find((p) => p.type === "sources" && p.values.uri === url);
      if (src) plan.push({ type: "sub_issue_sources", key: `v03|${code}|${src.key}`, values: { context: "v03 review source (exact URL match)" }, refs: { sub_issue_id: ["sub_issues", `v03|${code}`], source_id: ["sources", src.key] }, sheet: "Sub Issues", row: r.row, raw: null });
      if (/chatgpt\.com\/library/i.test(url)) L("warning", "private_reference", `Active ${code}: a source points to a private ChatGPT library file; shown as a private reference, never as a public source`, r, code);
    }
  }
  const perParent = new Map<string, number>();
  for (const [code] of active) if (!retiredCodes.has(code)) perParent.set(code.slice(0, 2), (perParent.get(code.slice(0, 2)) ?? 0) + 1);
  const retiredIssues = new Set(ctx.issueCodes.filter((i) => [...active.keys()].some((c) => c.startsWith(i + ".")) && ![...active.keys()].some((c) => c.startsWith(i + ".") && !retiredCodes.has(c))));
  const notThree = ctx.issueCodes.filter((i) => !retiredIssues.has(i) && perParent.get(i) !== 3);
  const nActive = active.size - retiredCodes.size;
  if (retiredCodes.size) L("info", "baseline_ok", `${retiredCodes.size} question(s) marked retired (moved to another workspace): ${[...retiredCodes].join(", ")}`);
  if (nActive !== 66 && !retiredCodes.size) L("warning", "baseline_mismatch", `Active questions: ${active.size}, v04 contract is 66`);
  if (notThree.length) L("warning", "baseline_mismatch", `Issues without exactly three active questions: ${notThree.join(", ")}`);
  else L("info", "baseline_ok", `Active taxonomy v03: ${nActive} active questions, exactly three per active issue`);

  // ---------------------------------------------------------------- crosswalk (69 legacy → 66 active)
  const legacyCodes = new Set(rows("Sub Issues").map((r) => S(r, "Sub-issue ID")).filter(Boolean) as string[]);
  const mapped = new Map<string, string>();
  const componentCodes = new Map<string, Record<string, string>>(); // active → {legacy: final code}
  for (const r of rows("Review Crosswalk")) {
    const legacy = S(r, "Legacy ID"), target = S(r, "v03 ID");
    if (!legacy || !target) { L("error", "missing_required", "Crosswalk row without Legacy ID or v03 ID", r); continue; }
    if (mapped.has(legacy)) { L("error", "duplicate_id", `Legacy ${legacy} mapped more than once`, r, legacy); continue; }
    if (!legacyCodes.has(legacy)) { L("error", "missing_link", `Crosswalk legacy ${legacy} not in Baseline Sub Issues`, r, legacy); continue; }
    if (!active.has(target)) { L("error", "missing_link", `Crosswalk target ${target} not an active question`, r, legacy); continue; }
    const final = S(r, "Final v03 code");
    if (final && !verdictCodes.has(final)) L("error", "unknown_code", `Crosswalk ${legacy}: final code "${final}" unknown`, r, legacy);
    mapped.set(legacy, target);
    componentCodes.set(target, { ...(componentCodes.get(target) ?? {}), [legacy]: final ?? "NA" });
    plan.push({
      type: "sub_issue_lineage", key: legacy, sheet: r.sheet, row: r.row, raw: r.values,
      refs: { legacy_sub_issue_id: ["sub_issues", legacy], active_sub_issue_id: ["sub_issues", `v03|${target}`] },
      values: { label_27nov: S(r, "27 Nov label (review terminology)"), first_review: S(r, "First review"), final_code: final, reasoning: S(r, "Final reasoning"), sources: S(r, "Sources") },
    });
    if (legacy !== target) L("info", "lineage", `Legacy ${legacy} → active ${target}${[...mapped.values()].filter((t) => t === target).length > 1 ? " (merged question)" : ""}`, r, legacy);
  }
  const unmapped = [...legacyCodes].filter((c) => !mapped.has(c));
  if (unmapped.length) L("error", "missing_link", `Legacy questions not mapped: ${unmapped.join(", ")}`);
  else L("info", "baseline_ok", `Crosswalk: all ${legacyCodes.size} legacy questions mapped exactly once to ${new Set(mapped.values()).size} active questions`);
  const orphanActive = [...active.keys()].filter((a) => ![...mapped.values()].includes(a));
  if (orphanActive.length) L("warning", "missing_link", `Active questions without a legacy predecessor: ${orphanActive.join(", ")}`);
  // consistency with "Legacy sub-issue IDs" on the active sheet
  for (const [code, r] of active) {
    const listed = splitList(S(r, "Legacy sub-issue IDs")).sort().join(",");
    const viaCrosswalk = Object.keys(componentCodes.get(code) ?? {}).sort().join(",");
    if (listed && listed !== viaCrosswalk) L("warning", "conflicting_mapping", `Active ${code}: legacy IDs "${listed}" on Sub Issues differ from crosswalk "${viaCrosswalk}"`, r, code);
  }

  // ---------------------------------------------------------------- monthly observations
  const months = new Set<string>();
  const monthStatus: Record<string, "draft" | "closed"> = {};
  const has = (r: RawRow, h: string) => h in r.values; // optional columns written by the platform's own export
  const seenKeys = new Map<string, number>();
  const obsByPeriod = new Map<string, Map<string, { impl: string; verdict: string; setting: string | null; kind: string }>>();
  for (const r of rows("Monthly History")) {
    const keyRaw = S(r, "Period key (YYYY-MM|ID)");
    if (!keyRaw) continue;
    const k = parsePeriodKey(keyRaw);
    if (!k) { L("error", "invalid_month", `Monthly History key "${keyRaw}" is not YYYY-MM|NN.NN with a valid month`, r, keyRaw); continue; }
    if (seenKeys.has(keyRaw)) { L("error", "duplicate_id", `Monthly History key ${keyRaw} duplicates row ${seenKeys.get(keyRaw)}`, r, keyRaw); continue; }
    seenKeys.set(keyRaw, r.row);
    if (!active.has(k.code)) { L("error", "missing_parent", `Monthly History ${keyRaw}: ${k.code} is not an active question`, r, keyRaw); continue; }
    const impl = S(r, "Implementation code"), verdict = S(r, "Full-test code") ?? "NA";
    const status = has(r, "Status") ? parseReadiness(S(r, "Status")) : null; // platform export: the single status scale
    if (status && !status.ok) { L("error", "unknown_code", `Monthly History ${keyRaw}: status "${S(r, "Status")}" unknown`, r, keyRaw); continue; }
    if (!(status?.code && !impl) && (!impl || !implCodes.has(impl))) { L("error", "unknown_code", `Monthly History ${keyRaw}: implementation code "${impl}" unknown`, r, keyRaw); continue; }
    if (!verdictCodes.has(verdict)) { L("error", "unknown_code", `Monthly History ${keyRaw}: full-test code "${verdict}" unknown`, r, keyRaw); continue; }
    const comps = componentCodes.get(k.code) ?? {};
    const merged = Object.keys(comps).length > 1;
    if (merged && mergeVerdicts(Object.values(comps)) !== verdict) {
      L("warning", "conflicting_verdict", `Monthly History ${keyRaw}: verdict ${verdict} differs from merge rule over components ${JSON.stringify(comps)} (${mergeVerdicts(Object.values(comps))}); stored as supplied, flagged for review`, r, keyRaw);
    }
    const note = S(r, "Movement note");
    const kindCol = has(r, "Change kind") ? S(r, "Change kind") : null;
    if (kindCol && !["baseline", "no_new_evidence", "event", "editorial"].includes(kindCol)) { L("error", "unknown_code", `Monthly History ${keyRaw}: change kind "${kindCol}" unknown`, r, keyRaw); continue; }
    const kind = kindCol ?? changeKindFromNote(note);
    months.add(k.period);
    if (has(r, "Month status")) {
      const st = S(r, "Month status") === "draft" ? "draft" : "closed";
      if (monthStatus[k.period] === "draft" || st === "draft") monthStatus[k.period] = "draft"; else monthStatus[k.period] = st;
    }
    if (!obsByPeriod.has(k.period)) obsByPeriod.set(k.period, new Map());
    obsByPeriod.get(k.period)!.set(k.code, { impl: impl ?? "X", verdict, setting: S(r, "Evidence setting"), kind });
    const sources = S(r, "Sources (restricted records stay private)");
    if (/chatgpt\.com\/library/i.test(sources ?? "")) L("info", "private_reference", `${keyRaw}: private ChatGPT library link kept as a private reference`, r, keyRaw);
    plan.push({
      type: "observations", key: keyRaw.trim(), sheet: r.sheet, row: r.row, raw: r.values,
      refs: { sub_issue_id: ["sub_issues", `v03|${k.code}`] },
      values: {
        period: k.period, impl_code: impl, ...(status ? { readiness: status.code } : {}), setting: S(r, "Evidence setting"), observed_milestone: S(r, "Observed implementation milestone"),
        next_milestone: S(r, "Next observable milestone"), full_test_code: verdict,
        component_verdicts: has(r, "Component verdicts") ? S(r, "Component verdicts") : merged && mergeVerdicts(Object.values(comps)) === verdict ? JSON.stringify(comps) : null,
        ...(has(r, "Event date") ? { event_date: isoDate(r.values["Event date"]) } : {}),
        evidence_basis: S(r, "Evidence basis"), regulatory_status_text: S(r, "Regulatory status recorded"), sources,
        review_date: isoDate(r.values["Review date"]), movement_note: note, change_kind: kind, owner_text: S(r, "Review owner (optional)"),
      },
    });
  }
  for (const [p, m] of obsByPeriod) {
    const c = (code: string) => [...m.values()].filter((o) => o.impl === code).length;
    const v = (code: string) => [...m.values()].filter((o) => o.verdict === code).length;
    const msg = `${p}: ${m.size} observations · stages G ${c("G")} · D ${c("D")} · S ${c("S")} · P ${c("P")} · U ${c("U")} · R ${c("R")} · X ${c("X") + (active.size - m.size)} · verdicts N1 ${v("N1")} · A2 ${v("A2")} · T3 ${v("T3")} · D4 ${v("D4")} · E5 ${v("E5")} · NA ${v("NA") + (active.size - m.size)}`;
    L("info", "month_summary", msg);
    reconciliation.push(msg);
  }

  // ---------------------------------------------------------------- reconcile with the workbook's own reference views (cached values)
  const stageLabel = new Map(vocabTerms.filter((t) => t.vocab === "impl_stage").map((t) => [t.code, t.label]));
  const verdictLabel = new Map(vocabTerms.filter((t) => t.vocab === "full_test").map((t) => [t.code, t.label]));
  const detail = wbRaw.sheets.get("Monthly Detail")?.rows ?? [];
  const mapRows = wbRaw.sheets.get("Monthly Map")?.rows ?? [];
  // the reference views show the month selected in Monthly Map!B2; v04 ships November
  const refPeriod = [...months].sort()[0];
  if (detail.length && refPeriod) {
    const m = obsByPeriod.get(refPeriod)!;
    let ok = 0;
    const mism: string[] = [];
    for (const r of detail) {
      const id = S(r, "ID");
      if (!id) continue;
      const o = m.get(id);
      const exp = { stage: S(r, "Stage code"), label: S(r, "Implementation stage"), setting: S(r, "Setting"), verdict: S(r, "Full-test verdict"), move: S(r, "Monthly movement") };
      const got = { stage: o?.impl ?? "X", label: stageLabel.get(o?.impl ?? "X") ?? null, setting: o?.setting ?? null, verdict: verdictLabel.get(o?.verdict ?? "NA") ?? null, move: o ? "First observation" : "No review" };
      const diffs = (Object.keys(exp) as (keyof typeof exp)[]).filter((k2) => exp[k2] !== null && exp[k2] !== got[k2]);
      if (diffs.length) mism.push(`${id}: ${diffs.map((d) => `${d} workbook="${exp[d]}" app="${got[d]}"`).join("; ")}`);
      else ok++;
    }
    const line = `Monthly Detail (${refPeriod}): ${ok}/${detail.length} rows match the app's derived stage, label, setting, verdict and movement`;
    L(mism.length ? "warning" : "info", "reconciliation", line + (mism.length ? ` — mismatches: ${mism.slice(0, 5).join(" | ")}` : ""));
    reconciliation.push(line);
  }
  if (mapRows.length && refPeriod) {
    const m = obsByPeriod.get(refPeriod)!;
    const bad: string[] = [];
    for (const r of mapRows) {
      const lbl = S(r, "Implementation stage"), n = r.values["Questions"];
      const code = [...stageLabel].find(([, l]) => l === lbl)?.[0];
      if (!code || typeof n !== "number") continue;
      const got = code === "X" ? active.size - [...m.values()].filter((o) => o.impl !== "X").length : [...m.values()].filter((o) => o.impl === code).length;
      if (got !== n) bad.push(`${lbl}: workbook ${n}, app ${got}`);
    }
    const line = `Monthly Map (${refPeriod}) stage counts: ${bad.length ? "MISMATCH " + bad.join("; ") : "all 7 counts match"}`;
    L(bad.length ? "warning" : "info", "reconciliation", line);
    reconciliation.push(line);
  }
  return { months: [...months].sort(), monthStatus, vocabTerms, reconciliation };
}
