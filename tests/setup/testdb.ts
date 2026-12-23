/**
 * Builds an isolated test database (eumr_test): drop → roles → migrations → import of the actual
 * workbook → demo users → SYNTHETIC security fixtures. Never touches the development database.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { loadEnv } from "../../scripts/env";

export const TEST_DB = "eumr_test";
export const ROOT = path.resolve(__dirname, "../..");
export const WORKBOOK = path.join(ROOT, "data", "RP_EUMR_Implementation_Register.xlsx");
export const WORKBOOK_V04 = path.join(ROOT, "data", "RP_EUMR_Monthly_Implementation_Tracker_v04_2026-11-30.xlsx");
export const WORKBOOK_COAL = path.join(ROOT, "data", "RP_EUMR_Coal_Implementation_Register_v01_2026-11-30.xlsx");
export const PRE_MIGRATION_EVIDENCE = "EV-8001";
export const DEMO_PASSWORD = "local-demo-password";

const swapDb = (url: string) => {
  const u = new URL(url);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
};

/** Point all DATABASE_* variables at the test database (idempotent). */
export function configureTestEnv() {
  loadEnv(path.join(ROOT, ".env"));
  for (const k of ["DATABASE_URL", "DATABASE_OWNER_URL", "DATABASE_PUBLIC_URL"]) {
    if (!process.env[k]) throw new Error(`${k} missing`);
    process.env[k] = swapDb(process.env[k]!);
  }
  return { app: process.env.DATABASE_URL!, owner: process.env.DATABASE_OWNER_URL!, pub: process.env.DATABASE_PUBLIC_URL! };
}

export async function prepareTestDb() {
  const env = configureTestEnv();
  const run = (script: string, args: string[] = []) =>
    execFileSync(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "scripts", script), ...args], {
      cwd: ROOT, env: process.env, stdio: "pipe",
    });
  run("db-setup.ts", ["--drop"]);
  run("migrate.ts", ["--until=025"]); // 026 (D53) is applied below, after the data it changes, as on the owner's database
  const { runImport } = await import("../../src/importer/apply");
  const s = await runImport({ file: WORKBOOK, commit: true, connectionString: env.owner, operator: "test" });
  if (!s.committed) throw new Error(`test import failed: ${s.errors} errors`);
  const { createDemoUsers } = await import("../../scripts/demo-users");
  await createDemoUsers(env.owner, DEMO_PASSWORD);
  // a researcher's record linked to the legacy question 07.03 BEFORE the v04 migration (must survive it)
  const { withUser } = await import("../../src/lib/db");
  const { createRecord, insertRow } = await import("../../src/lib/records");
  const { Client } = await import("pg");
  const c = new Client({ connectionString: env.owner });
  await c.connect();
  const rid = (await c.query("select id from app.users where email = 'researcher@example.org'")).rows[0].id;
  await c.end();
  await withUser(rid, async (db) => {
    const legacy = (await db.query("select id from app.sub_issues where code = '07.03'")).rows[0].id;
    const ev = await createRecord(db, "evidence_items", "team");
    await insertRow(db, "evidence_items", ev, { code: PRE_MIGRATION_EVIDENCE, claim: "SYNTHETIC pre-migration note on cross-border verifier oversight" });
    const l = await createRecord(db, "evidence_links", "team");
    await insertRow(db, "evidence_links", l, { evidence_id: ev, sub_issue_id: legacy, stance: "context" });
  });
  // v04 migration: 69 legacy → 66 active questions + November baseline observations
  const s4 = await runImport({ file: WORKBOOK_V04, commit: true, connectionString: env.owner, operator: "test" });
  if (!s4.committed) throw new Error(`test v04 import failed: ${s4.errors} errors`);
  // coal workspace (and the oil & gas cutover it carries)
  const sc = await runImport({ file: WORKBOOK_COAL, commit: true, connectionString: env.owner, operator: "test" });
  if (!sc.committed) throw new Error(`test coal import failed: ${sc.errors} errors`);
  const { seedCommissionActs } = await import("../../scripts/seed-commission-acts");
  await seedCommissionActs(env.owner, true);
  const { seedQuestionLinks } = await import("../../scripts/seed-question-links");
  await seedQuestionLinks(env.owner, true);
  const { seedQuestionDeadlines } = await import("../../scripts/seed-question-deadlines");
  await seedQuestionDeadlines(env.owner, true);
  const { seedUpdateOies } = await import("../../scripts/seed-update-2026-12-oies");
  await seedUpdateOies(env.owner, true);
  const { removeIssues } = await import("../../scripts/remove-issues-2026-12");
  await removeIssues(env.owner, true);
  const { restructure07 } = await import("../../scripts/restructure-07-2026-12");
  await restructure07(env.owner, true);
  const { retitleQuestions } = await import("../../scripts/retitle-questions-2026-12");
  await retitleQuestions(env.owner, true);
  const { decemberSources } = await import("../../scripts/sources-2026-12-december");
  await decemberSources(env.owner, true);
  const { migrate } = await import("../../scripts/migrate");
  await migrate(env.owner, true);
  const { restructure151619 } = await import("../../scripts/restructure-15-16-19-2026-12");
  await restructure151619(env.owner, true);
  const { appPool } = await import("../../src/lib/db");
  await appPool().end();
  (globalThis as { __eumrPool?: unknown }).__eumrPool = undefined;
  return env;
}
