/**
 * Creates LOCAL DEMO accounts (synthetic people, example.org addresses) for the private prototype.
 * Never run against a shared or production database. Passwords come from DEMO_PASSWORD (default
 * printed below) and are only suitable for a local machine.
 *
 *   npm run users:demo
 */
import { Client } from "pg";
import { loadEnv } from "./env";
import { hashPassword } from "../src/lib/passwords";

loadEnv();

export const DEMO_USERS = [
  { email: "researcher@example.org", name: "Demo Researcher", aff: "Research team (demo)", roles: ["researcher"], groups: ["core-research-team"] },
  { email: "coordinator@example.org", name: "Demo Coordinator", aff: "Research team (demo)", roles: ["coordinator", "researcher"], groups: ["core-research-team", "coordinators"] },
  { email: "reviewer@example.org", name: "Demo Reviewer", aff: "Independent (demo)", roles: ["reviewer"], groups: ["core-research-team"] },
  { email: "publisher@example.org", name: "Demo Publisher A", aff: "Editorial (demo)", roles: ["publisher", "researcher"], groups: ["core-research-team"] },
  { email: "publisher2@example.org", name: "Demo Publisher B", aff: "Editorial (demo)", roles: ["publisher"], groups: ["core-research-team"] },
  { email: "contributor.a@example.org", name: "Demo Contributor A", aff: "Synthetic Org Alpha", roles: ["contributor"], groups: [] },
  { email: "contributor.b@example.org", name: "Demo Contributor B", aff: "Synthetic Org Beta", roles: ["contributor"], groups: [] },
  { email: "colleague.a@example.org", name: "Demo Colleague of A", aff: "Synthetic Org Alpha", roles: ["contributor"], groups: [] },
  { email: "reader@example.org", name: "Demo Reader", aff: "External reader (demo)", roles: [], groups: ["readers"] },
  { email: "admin@example.org", name: "Demo Technical Admin", aff: "Operations (demo)", roles: ["admin", "importer"], groups: [] },
];

export async function createDemoUsers(connectionString: string, password: string) {
  const c = new Client({ connectionString });
  await c.connect();
  try {
    await c.query("begin");
    const hash = hashPassword(password);
    for (const u of DEMO_USERS) {
      const r = await c.query<{ id: string }>(
        `insert into app.users(email, display_name, affiliation, status) values ($1,$2,$3,'active')
         on conflict (lower(email)) do update set display_name = excluded.display_name returning id`, [u.email, u.name, u.aff]);
      const id = r.rows[0].id;
      await c.query(`insert into app.user_credentials(user_id, password_hash) values ($1,$2) on conflict (user_id) do update set password_hash = excluded.password_hash`, [id, hash]);
      for (const role of u.roles) await c.query("insert into app.role_grants(user_id, role) values ($1,$2) on conflict do nothing", [id, role]);
      for (const g of u.groups) await c.query("insert into app.group_members(group_id, user_id) select id, $2 from app.groups where slug = $1 on conflict do nothing", [g, id]);
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}

if (process.argv[1]?.endsWith("demo-users.ts")) {
  const pw = process.env.DEMO_PASSWORD ?? "local-demo-password";
  createDemoUsers(process.env.DATABASE_OWNER_URL!, pw)
    .then(() => {
      console.log(`Demo users ready (password: ${process.env.DEMO_PASSWORD ? "from DEMO_PASSWORD" : pw}):`);
      for (const u of DEMO_USERS) console.log(`  ${u.email.padEnd(28)} roles=${u.roles.join(",")} groups=${u.groups.join(",") || "-"}`);
    })
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
