/**
 * Restores a backup made by `npm run db:backup`. REPLACES the current database entirely.
 *   npx tsx scripts/restore.ts backups\eumr-20261130T120000Z.dump --confirm
 * Steps: verify the checksum → drop and recreate the database (DATABASE_ADMIN_URL) → pg_restore.
 * Do not run migrations before restoring: the dump already contains the schema. Run `npm run db:migrate`
 * AFTER restoring an older backup to bring it up to the current version.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadEnv } from "./env";
import { findPgTool, pgEnv } from "./pgtools";
import { sha256File } from "./backup";

loadEnv();

export function restore(dump: string, url = process.env.DATABASE_OWNER_URL!) {
  if (!fs.existsSync(dump)) throw new Error(`Backup file not found: ${dump}`);
  const sumFile = `${dump}.sha256`;
  if (!fs.existsSync(sumFile)) throw new Error(`Checksum file missing: ${sumFile}`);
  const expected = fs.readFileSync(sumFile, "utf8").trim().split(/\s+/)[0];
  if (sha256File(dump) !== expected) throw new Error("Checksum mismatch: the backup file is damaged or was modified. Nothing restored.");
  const tsx = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  execFileSync(process.execPath, [tsx, path.join("scripts", "db-setup.ts"), "--drop"], { stdio: "inherit", env: process.env });
  const owner = decodeURIComponent(new URL(url).username);
  execFileSync(findPgTool("pg_restore"), ["--no-owner", `--role=${owner}`, "--exit-on-error", `--dbname=${new URL(url).pathname.slice(1)}`, dump], { env: pgEnv(url), stdio: "inherit" });
}

if (process.argv[1] && process.argv[1].endsWith("restore.ts")) {
  const dump = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!dump) {
    console.error("Usage: npx tsx scripts/restore.ts <backup .dump file> --confirm");
    const dir = "backups";
    if (fs.existsSync(dir)) console.error("Available backups:\n" + fs.readdirSync(dir).filter((f) => f.endsWith(".dump")).sort().reverse().map((f) => "  " + path.join(dir, f)).join("\n"));
    process.exit(1);
  }
  if (!process.argv.includes("--confirm")) {
    console.error(`This REPLACES the whole database with ${dump}. Everything entered since that backup is lost.\nRe-run with --confirm to proceed (tip: run npm run db:backup first).`);
    process.exit(1);
  }
  try {
    restore(dump);
    console.log("Restore complete. Then run: npm run db:migrate   (applies any newer migrations)");
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
