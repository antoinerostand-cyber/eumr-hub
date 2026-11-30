/**
 * Applies an import plan inside ONE transaction as the owner role.
 * - new records: envelope (owner = system import principal, private/draft) + row + default grants
 * - unchanged (same hash): nothing
 * - changed upstream, not edited locally: updated (revision recorded)
 * - edited locally since import: NOT overwritten; reported as conflict
 * Dry-run executes the same path and rolls back.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { readWorkbook } from "./read";
import { buildPlan, EXPECTED_HEADERS, type LogEntry, type Planned, type Vocab } from "./plan";
import { stableStringify } from "./parse";

export const SYSTEM_IMPORT_USER = "00000000-0000-0000-0000-000000000001";

export type ImportSummary = {
  batchId: string;
  mode: "dry_run" | "commit";
  checksum: string;
  file: string;
  perType: Record<string, { inserted: number; updated: number; unchanged: number; conflicts: number }>;
  log: LogEntry[];
  errors: number;
  warnings: number;
  committed: boolean;
};

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`unsafe identifier ${s}`);
  return `"${s}"`;
};

async function loadVocab(c: Client): Promise<Vocab> {
  const res = await c.query<{ vocab: string; raw_value: string; code: string }>("select vocab, raw_value, code from app.vocab_mappings");
  const mappings = new Map<string, Map<string, string>>();
  for (const r of res.rows) {
    if (!mappings.has(r.vocab)) mappings.set(r.vocab, new Map());
    mappings.get(r.vocab)!.set(r.raw_value, r.code);
  }
  return { mappings };
}

export async function runImport(opts: { file: string; commit: boolean; connectionString: string; operator?: string }): Promise<ImportSummary> {
  const buf = fs.readFileSync(opts.file);
  const checksum = crypto.createHash("sha256").update(buf).digest("hex");
  const wb = await readWorkbook(opts.file, EXPECTED_HEADERS, ["Monthly Detail", "Monthly Map"]);

  const c = new Client({ connectionString: opts.connectionString });
  await c.connect();
  const mode = opts.commit ? "commit" : "dry_run";
  try {
    const vocab = await loadVocab(c);
    const { plan, log, rawRows, profile, v04 } = buildPlan(wb, vocab);
    const prev = await c.query("select id, started_at from app.import_batches where checksum=$1 and mode='commit' and status='completed' order by started_at desc limit 1", [checksum]);
    if (prev.rowCount) log.push({ severity: "info", code: "same_checksum", message: `Identical file already committed (batch ${prev.rows[0].id}); expecting no changes.` });

    const batch = await c.query<{ id: string }>("insert into app.import_batches(file_name, checksum, mode, operator) values ($1,$2,$3,$4) returning id",
      [path.basename(opts.file), checksum, mode, opts.operator ?? process.env.USER ?? "cli"]);
    const batchId = batch.rows[0].id;
    const errors = log.filter((l) => l.severity === "error").length;

    const perType: ImportSummary["perType"] = {};
    let committed = false;

    await c.query("begin");
    try {
      await c.query("select set_config('app.user_id', $1, true)", [SYSTEM_IMPORT_USER]);
      const groups = await c.query<{ slug: string; id: string }>("select slug, id from app.groups where slug in ('core-research-team','coordinators')");
      const gid = Object.fromEntries(groups.rows.map((g) => [g.slug, g.id]));
      // v04: authoritative dictionaries and review months first (needed by validation triggers / FKs)
      if (v04) {
        for (const t of v04.vocabTerms) {
          await c.query(`insert into app.vocab_terms(vocab, code, label, definition, sort_order, fill, text_color) values ($1,$2,$3,$4,$5,$6,$7)
            on conflict (vocab, code) do update set label = excluded.label, definition = excluded.definition, sort_order = excluded.sort_order, fill = excluded.fill, text_color = excluded.text_color`,
            [t.vocab, t.code, t.label, t.definition, t.sort_order, t.fill, t.text_color]);
        }
        for (const m of v04.months) {
          // imported months are completed reviews: stored closed (baseline), never reopened by a refresh
          await c.query(`insert into app.review_months(period, status, note, closed_at) values ($1, 'closed', 'Imported from the monthly tracker workbook', now()) on conflict (period) do nothing`, [m]);
        }
      }
      const ids = new Map<string, string>(); // type|key -> uuid
      const existing = await c.query<{ record_type: string; import_key: string; id: string; import_hash: string; locally_modified: boolean }>(
        "select record_type, import_key, id, import_hash, locally_modified from app.records where import_key is not null");
      const ex = new Map(existing.rows.map((r) => [`${r.record_type}|${r.import_key}`, r]));
      for (const r of existing.rows) ids.set(`${r.record_type}|${r.import_key}`, r.id);

      for (const p of plan) {
        const stats = (perType[p.type] ??= { inserted: 0, updated: 0, unchanged: 0, conflicts: 0 });
        const resolved: Record<string, unknown> = { ...p.values };
        let unresolved = false;
        for (const [col, [t, k]] of Object.entries(p.refs ?? {})) {
          const id = ids.get(`${t}|${k}`);
          if (!id) { unresolved = true; log.push({ severity: "error", code: "unresolved_reference", message: `${p.type} ${p.key}: ${col} → ${t} ${k} unavailable; skipped`, sheet: p.sheet, row: p.row ?? undefined, key: p.key }); break; }
          resolved[col] = id;
        }
        if (unresolved) continue;
        const hash = crypto.createHash("sha256").update(stableStringify({ v: p.values, r: p.refs ?? {} })).digest("hex");
        const prior = ex.get(`${p.type}|${p.key}`);
        const cols = Object.keys(resolved);
        if (!prior) {
          const rec = await c.query<{ id: string }>(
            `insert into app.records(record_type, owner_user_id, created_by, updated_by, import_key, import_batch_id, source_sheet, source_row, source_values, import_hash, contains_personal_data)
             values ($1,$2,$2,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
            [p.type, SYSTEM_IMPORT_USER, p.key, batchId, p.sheet, p.row, p.raw ? JSON.stringify(p.raw) : null, hash, !!p.flags?.containsPersonalData]);
          const id = rec.rows[0].id;
          if (p.assignCode) {
            const code = await c.query<{ code: string }>("select app.next_code($1,$2) as code", p.assignCode);
            resolved.code = code.rows[0].code;
            cols.push("code");
          }
          const allCols = ["id", ...cols];
          await c.query(`insert into app.${ident(p.type)}(${allCols.map(ident).join(",")}) values (${allCols.map((_, i) => `$${i + 1}`).join(",")})`,
            [id, ...cols.map((k) => resolved[k])]);
          if (gid["core-research-team"]) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,2,$3)", [id, gid["core-research-team"], SYSTEM_IMPORT_USER]);
          if (gid["coordinators"]) await c.query("insert into app.record_permissions(record_id, group_id, level, granted_by) values ($1,$2,3,$3)", [id, gid["coordinators"], SYSTEM_IMPORT_USER]);
          ids.set(`${p.type}|${p.key}`, id);
          stats.inserted++;
        } else if (prior.import_hash === hash) {
          stats.unchanged++;
        } else if (prior.locally_modified) {
          stats.conflicts++;
          log.push({ severity: "warning", code: "local_edit_preserved", message: `${p.type} ${p.key} changed in the workbook but was edited in the platform; local version kept, review manually`, sheet: p.sheet, row: p.row ?? undefined, key: p.key });
        } else {
          if (cols.length) {
            await c.query(`update app.${ident(p.type)} set ${cols.map((k, i) => `${ident(k)} = $${i + 2}`).join(", ")} where id = $1`, [prior.id, ...cols.map((k) => resolved[k])]);
          }
          await c.query("update app.records set import_hash=$2, import_batch_id=$3, source_row=$4, source_values=$5, locally_modified=false where id=$1",
            [prior.id, hash, batchId, p.row, p.raw ? JSON.stringify(p.raw) : null]);
          stats.updated++;
        }
      }

      // records previously imported but absent from this workbook: never deleted
      const planned = new Set(plan.map((p) => `${p.type}|${p.key}`));
      for (const r of existing.rows) {
        if (!planned.has(`${r.record_type}|${r.import_key}`)) log.push({ severity: "warning", code: "absent_from_workbook", message: `${r.record_type} ${r.import_key} exists from an earlier import but is not in this workbook; kept unchanged`, key: r.import_key });
      }

      // keep human-facing code counters ahead of imported codes (never recycle)
      await c.query(`insert into app.code_counters(prefix, next_value)
        select 'SOL', coalesce(max(substring(code from 5)::int),0)+1 from app.solutions where code ~ '^SOL-[0-9]+$'
        on conflict (prefix) do update set next_value = greatest(app.code_counters.next_value, excluded.next_value)`);
      await c.query(`insert into app.code_counters(prefix, next_value)
        select 'R', coalesce(max(substring(code from 2)::int),0)+1 from app.sources where code ~ '^R[0-9]+$'
        on conflict (prefix) do update set next_value = greatest(app.code_counters.next_value, excluded.next_value)`);
      await c.query(`insert into app.code_counters(prefix, next_value)
        select 'ISSUE', coalesce(max(code::int),0)+1 from app.issues
        on conflict (prefix) do update set next_value = greatest(app.code_counters.next_value, excluded.next_value)`);

      if (profile === "v04" && errors === 0) {
        // stored schema version: the crosswalk has been applied once; v03 is now the active taxonomy
        const before = (await c.query<{ value: string }>("select value from app.settings where key = 'active_taxonomy'")).rows[0]?.value;
        await c.query("update app.settings set value = 'v03', updated_at = now() where key = 'active_taxonomy'");
        log.push({ severity: "info", code: "migration", message: before === "v03" ? "Taxonomy already v03: internal IDs retained, no migration re-applied" : `Taxonomy migrated ${before} → v03 (69 legacy questions retained as history and linked to their active successors)` });
      }
      if (opts.commit && errors === 0) {
        await c.query("commit");
        committed = true;
      } else {
        await c.query("rollback");
        if (opts.commit && errors) log.push({ severity: "error", code: "commit_refused", message: `${errors} error(s) found; nothing committed. Fix or quarantine and re-run.` });
      }
    } catch (e) {
      await c.query("rollback");
      throw e;
    }

    // batch log is kept for both dry-runs and commits (restricted to the importer role)
    await c.query("begin");
    for (const r of rawRows) {
      await c.query("insert into app.import_rows(batch_id, sheet, row_number, raw, outcome) values ($1,$2,$3,$4,$5)",
        [batchId, r.sheet, r.row, JSON.stringify(r.values), committed ? "committed" : "not_committed"]);
    }
    for (const l of log) {
      await c.query("insert into app.import_log(batch_id, severity, sheet, row_number, record_key, code, message) values ($1,$2,$3,$4,$5,$6,$7)",
        [batchId, l.severity, l.sheet ?? null, l.row ?? null, l.key ?? null, l.code, l.message]);
    }
    const summary = { perType, errors: log.filter((l) => l.severity === "error").length, warnings: log.filter((l) => l.severity === "warning").length, committed };
    await c.query("update app.import_batches set status='completed', finished_at=now(), summary=$2 where id=$1", [batchId, JSON.stringify(summary)]);
    await c.query("commit");

    return { batchId, mode, checksum, file: opts.file, perType, log, errors: summary.errors, warnings: summary.warnings, committed };
  } finally {
    await c.end();
  }
}

export function formatSummary(s: ImportSummary, verbose = false): string {
  const lines: string[] = [];
  lines.push(`Import ${s.mode.toUpperCase()} — batch ${s.batchId}`);
  lines.push(`File: ${path.basename(s.file)}  sha256: ${s.checksum}`);
  lines.push("");
  lines.push("| record type | inserted | updated | unchanged | conflicts |");
  lines.push("|---|---:|---:|---:|---:|");
  for (const [t, v] of Object.entries(s.perType)) lines.push(`| ${t} | ${v.inserted} | ${v.updated} | ${v.unchanged} | ${v.conflicts} |`);
  lines.push("");
  lines.push(`Errors: ${s.errors}  Warnings: ${s.warnings}  Committed: ${s.committed ? "yes" : "no"}`);
  lines.push("");
  const shown = verbose ? s.log : s.log.filter((l) => l.severity !== "info" || ["baseline_ok", "readiness_distribution", "derived_sheet_ignored", "same_checksum", "reconciliation", "month_summary", "migration", "dictionary", "workbook_profile"].includes(l.code));
  for (const l of shown) lines.push(`- [${l.severity}] ${l.code}${l.sheet ? ` (${l.sheet}${l.row ? ` row ${l.row}` : ""})` : ""}: ${l.message}`);
  return lines.join("\n");
}

export type { Planned };
