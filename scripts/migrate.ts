/**
 * Applies db/migrations/*.sql in order, once each, as the owner role.
 * --until=NNN stops after migration NNN (the test setup uses it to replay the owner's history of data scripts).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();

export async function migrate(connectionString = process.env.DATABASE_OWNER_URL!, quiet = false, until?: string) {
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql") && (!until || f.slice(0, until.length) <= until)).sort();
  const c = new Client({ connectionString });
  await c.connect();
  try {
    await c.query(`create table if not exists public.schema_migrations (
      name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const app = new URL(process.env.DATABASE_URL!).username;
    const pub = new URL(process.env.DATABASE_PUBLIC_URL!).username;
    for (const f of files) {
      // normalise line endings so a Windows checkout (CRLF) has the same checksum as the original (LF)
      const sqlRaw = fs.readFileSync(path.join(dir, f), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
      const sql = sqlRaw.replaceAll(":app_role", `"${app}"`).replaceAll(":public_role", `"${pub}"`);
      const sum = crypto.createHash("sha256").update(sqlRaw).digest("hex");
      const done = await c.query("select checksum from public.schema_migrations where name=$1", [f]);
      if (done.rowCount) {
        if (done.rows[0].checksum !== sum) throw new Error(`Migration ${f} changed after being applied; add a new migration instead.`);
        continue;
      }
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("insert into public.schema_migrations(name, checksum) values ($1,$2)", [f, sum]);
        await c.query("commit");
        if (!quiet) console.log(`applied ${f}`);
      } catch (e) {
        await c.query("rollback");
        throw new Error(`${f}: ${(e as Error).message}`);
      }
    }
    if (!quiet) console.log("migrations up to date");
  } finally {
    await c.end();
  }
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  const until = process.argv.find((a) => a.startsWith("--until="))?.slice("--until=".length);
  migrate(undefined, false, until).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
