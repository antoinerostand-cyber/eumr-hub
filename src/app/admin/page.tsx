import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { createGroup, inviteUser, setMembership, setUserRole, setUserStatus } from "@/server/actions";
import { Flash, fmtDate, type SP } from "@/components/ui";

const ROLES = ["admin", "coordinator", "researcher", "reviewer", "publisher", "contributor", "importer", "proposer", "committee"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (!user.roles.includes("admin") && !user.roles.includes("importer")) redirect("/?denied=1");
  const sp = await searchParams;
  const isAdmin = user.roles.includes("admin");
  const host = (await headers()).get("host") ?? "localhost:3000";
  const data = await withUser(user.id, async (db) => ({
    users: isAdmin ? (await db.query(`select u.id, u.email, u.display_name, u.affiliation, u.status, u.created_at,
        coalesce((select array_agg(role order by role) from app.role_grants g where g.user_id = u.id), '{}') as roles from app.users u order by u.display_name`)).rows : [],
    groups: (await db.query(`select g.*, coalesce((select json_agg(json_build_object('id', u.id, 'name', u.display_name)) from app.group_members m join app.users u on u.id = m.user_id where m.group_id = g.id), '[]') as members from app.groups g order by g.name`)).rows,
    batches: user.roles.includes("importer") ? (await db.query(`select id, file_name, checksum, mode, status, started_at, summary from app.import_batches order by started_at desc limit 20`)).rows : [],
    log: user.roles.includes("importer") ? (await db.query(`select l.severity, l.code, l.sheet, l.row_number, l.message from app.import_log l
        where l.batch_id = (select id from app.import_batches where mode='commit' and status='completed' order by started_at desc limit 1) and l.severity <> 'info' order by l.id`)).rows : [],
    system: isAdmin ? (await db.query(`select a.at, a.action, a.details, u.display_name from app.audit_events a left join app.users u on u.id = a.actor_id where a.record_id is null order by a.at desc limit 40`)).rows : [],
  }));
  const invite = typeof sp.invite === "string" ? sp.invite : null;
  return (
    <>
      <h1>Administration</h1>
      <p className="notice">Administrative roles manage accounts, groups and configuration. <strong>They do not grant access to content.</strong> All changes are audited. No e-mails are sent: invitation links are shown once below.</p>
      <Flash sp={sp} />
      {invite && <p className="flash ok">Invitation link (valid 72 h, shown once): <code>http://{host}/invite/{invite}</code></p>}
      {isAdmin && (
        <>
          <h2>Invite a user</h2>
          <form action={inviteUser} className="filters">
            <label>E-mail<input name="email" type="email" required /></label>
            <label>Display name<input name="display_name" required /></label>
            <label>Affiliation (informational only)<input name="affiliation" /></label>
            <fieldset><legend className="small">Access</legend>
              <label><input type="checkbox" name="reader" value="yes" /> <strong>Read-only reader</strong> (Readers group: sees everything shared with the team, cannot edit — leave the roles below unticked)</label>
              <label><input type="checkbox" name="roles" value="proposer" /> <strong>Can propose changes</strong> (reads like a reader, and proposes changes that the committee decides on)</label>
              <label><input type="checkbox" name="roles" value="committee" /> <strong>Committee member</strong> (reads like a reader, proposes, sees all proposals and gives an opinion; coordinators record the decisions — see <Link href="/help">Help</Link>)</label>
            </fieldset>
            <fieldset><legend className="small">Roles (for people who edit)</legend><div className="checks">{ROLES.filter((r) => r !== "proposer" && r !== "committee").map((r) => <label key={r}><input type="checkbox" name="roles" value={r} /> {r}</label>)}</div></fieldset>
            <button type="submit">Create invitation</button>
          </form>
          <h2>Users</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Name</th><th>E-mail</th><th>Affiliation</th><th>Status</th><th>Roles</th><th>Change role</th><th></th></tr></thead>
            <tbody>{data.users.map((u) => (
              <tr key={u.id}><td>{u.display_name}</td><td className="small">{u.email}</td><td className="small">{u.affiliation}</td><td>{u.status}</td><td className="small">{(u.roles as string[]).join(", ")}</td>
                <td>{u.status !== "system" && <form action={setUserRole} className="filters" style={{ padding: 2, margin: 0 }}><input type="hidden" name="user_id" value={u.id} />
                  <select name="role">{ROLES.map((r) => <option key={r}>{r}</option>)}</select><select name="op"><option value="add">add</option><option value="remove">remove</option></select><button type="submit" className="secondary">Apply</button></form>}</td>
                <td>{(u.status === "active" || u.status === "disabled") && <form action={setUserStatus}><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="status" value={u.status === "active" ? "disabled" : "active"} /><button className="danger" type="submit">{u.status === "active" ? "disable" : "enable"}</button></form>}</td></tr>
            ))}</tbody>
          </table></div>
          <h2>Groups</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Group</th><th>Kind</th><th>Members</th><th>Add / remove member</th></tr></thead>
            <tbody>{data.groups.map((g) => (
              <tr key={g.id}><td>{g.name}<div className="small muted">{g.description}</div></td><td>{g.kind}</td><td className="small">{(g.members as { name: string }[]).map((m) => m.name).join(", ") || "—"}</td>
                <td><form action={setMembership} className="filters" style={{ padding: 2, margin: 0 }}><input type="hidden" name="group_id" value={g.id} />
                  <select name="user_id">{data.users.filter((u) => u.status !== "system").map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}</select>
                  <select name="op"><option value="add">add</option><option value="remove">remove</option></select><button type="submit" className="secondary">Apply</button></form></td></tr>
            ))}</tbody>
          </table></div>
          <form action={createGroup} className="filters">
            <label>New group name<input name="name" required /></label>
            <label>Kind<select name="kind"><option value="team">team</option><option value="community">community</option><option value="organisation">organisation</option><option value="restricted">restricted</option></select></label>
            <label>Description<input name="description" /></label>
            <button type="submit">Create group</button>
          </form>
          <h2>System audit events</h2>
          <ul className="small">{data.system.map((e, i) => <li key={i}>{new Date(e.at).toISOString().slice(0, 16).replace("T", " ")} · {e.display_name ?? "system"} · {e.action} {e.details ? JSON.stringify(e.details) : ""}</li>)}</ul>
        </>
      )}
      {user.roles.includes("importer") && (
        <>
          <h2>Import batches (importing team only)</h2>
          <p className="small muted">Imports run from the CLI (<code>npm run import</code>) with an explicit --commit. Import is not approval for publication.</p>
          <div className="table-wrap"><table>
            <thead><tr><th>Started</th><th>File</th><th>Mode</th><th>Status</th><th>Errors / warnings</th><th>Checksum</th></tr></thead>
            <tbody>{data.batches.map((b) => <tr key={b.id}><td>{fmtDate(b.started_at)}</td><td>{b.file_name}</td><td>{b.mode}</td><td>{b.status}{b.summary?.committed ? " (committed)" : ""}</td><td>{b.summary?.errors ?? "?"} / {b.summary?.warnings ?? "?"}</td><td className="code small">{b.checksum.slice(0, 12)}…</td></tr>)}</tbody>
          </table></div>
          <h3>Review log of the latest committed import (warnings and errors)</h3>
          <ul className="small">{data.log.map((l, i) => <li key={i}>[{l.severity}] {l.code} {l.sheet && `(${l.sheet}${l.row_number ? ` row ${l.row_number}` : ""})`}: {l.message}</li>)}</ul>
        </>
      )}
    </>
  );
}
