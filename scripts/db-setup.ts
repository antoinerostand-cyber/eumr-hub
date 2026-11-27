/**
 * Creates the three database roles and the database. Requires a superuser connection
 * (DATABASE_ADMIN_URL). Idempotent. `--drop` drops and recreates the database.
 *
 * Roles:
 *  - eumr_owner  : owns all objects, runs migrations and the importer.
 *  - eumr_app    : NOBYPASSRLS, used by the web application for every request.
 *  - eumr_public : read-only access to the sanitised `pub` schema.
 */
import { Client } from "pg";
import { loadEnv } from "./env";

loadEnv();

function parse(url: string | undefined, name: string) {
  if (!url) throw new Error(`${name} is not set`);
  const u = new URL(url);
  return { user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), db: u.pathname.slice(1) };
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Unsafe identifier: ${s}`);
  return `"${s}"`;
};
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function main() {
  const drop = process.argv.includes("--drop");
  const owner = parse(process.env.DATABASE_OWNER_URL, "DATABASE_OWNER_URL");
  const app = parse(process.env.DATABASE_URL, "DATABASE_URL");
  const pub = parse(process.env.DATABASE_PUBLIC_URL, "DATABASE_PUBLIC_URL");
  if (owner.db !== app.db || owner.db !== pub.db) throw new Error("All URLs must point to the same database");

  const admin = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await admin.connect();
  try {
    for (const r of [
      { ...owner, extra: "NOSUPERUSER NOCREATEROLE" },
      { ...app, extra: "NOSUPERUSER NOCREATEROLE NOBYPASSRLS" },
      { ...pub, extra: "NOSUPERUSER NOCREATEROLE NOBYPASSRLS" },
    ]) {
      const exists = await admin.query("select 1 from pg_roles where rolname = $1", [r.user]);
      const verb = exists.rowCount ? "ALTER" : "CREATE";
      await admin.query(`${verb} ROLE ${ident(r.user)} LOGIN ${r.extra} PASSWORD ${lit(r.password)}`);
    }
    if (drop) {
      await admin.query(`DROP DATABASE IF EXISTS ${ident(owner.db)} WITH (FORCE)`);
      console.log(`Dropped database ${owner.db}`);
    }
    const db = await admin.query("select 1 from pg_database where datname = $1", [owner.db]);
    if (!db.rowCount) {
      await admin.query(`CREATE DATABASE ${ident(owner.db)} OWNER ${ident(owner.user)} ENCODING 'UTF8'`);
      console.log(`Created database ${owner.db}`);
    }
    await admin.query(`REVOKE ALL ON DATABASE ${ident(owner.db)} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE ${ident(owner.db)} TO ${ident(app.user)}, ${ident(pub.user)}, ${ident(owner.user)}`);
    console.log(`Roles ready: ${owner.user}, ${app.user}, ${pub.user}`);
  } finally {
    await admin.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
