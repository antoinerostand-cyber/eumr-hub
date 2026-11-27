import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { recordMeta } from "@/lib/queries";
import { grantAccess, revokeAccess, setDisclosure } from "@/server/actions";
import { Access, Flash, fmtDate, type SP } from "@/components/ui";

export default async function SharingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withUser(user.id, async (db) => {
    const meta = await recordMeta(db, id);
    if (!meta || Number(meta.my_level) < 3) return null; // same response as not found
    const grants = (await db.query(`select p.id, p.level, p.granted_at, u.display_name as user_name, g.name as group_name
      from app.record_permissions p left join app.users u on u.id = p.user_id left join app.groups g on g.id = p.group_id where p.record_id = $1 order by p.level desc`, [id])).rows;
    const users = (await db.query(`select id, display_name, affiliation from app.users where status = 'active' order by display_name`)).rows;
    const groups = (await db.query(`select id, name, kind from app.groups order by name`)).rows;
    return { meta, grants, users, groups };
  });
  if (!data) notFound();
  const { meta } = data;
  return (
    <>
      <h1>Sharing and disclosure</h1>
      <p className="lede">Record type <strong>{meta.record_type}</strong> · owner {meta.owner_name} · <Access level={meta.access_level} />. Access is deny-by-default: only the owner and the explicit grants below can see this record. Roles (admin, coordinator…) and organisation affiliation never grant access.</p>
      <Flash sp={sp} />
      <h2>Current grants</h2>
      <table><thead><tr><th>Principal</th><th>Level</th><th>Granted</th><th></th></tr></thead>
        <tbody>
          <tr><td>{meta.owner_name} (owner)</td><td>manage</td><td>{fmtDate(meta.created_at)}</td><td></td></tr>
          {data.grants.map((g) => (
            <tr key={g.id}><td>{g.user_name ?? `Group: ${g.group_name}`}</td><td>{["", "read", "edit", "manage"][g.level]}</td><td>{fmtDate(g.granted_at)}</td>
              <td><form action={revokeAccess}><input type="hidden" name="_id" value={id} /><input type="hidden" name="_perm" value={g.id} /><button className="danger" type="submit">revoke</button></form></td></tr>
          ))}
        </tbody></table>
      <h2>Grant access</h2>
      <form action={grantAccess} className="filters">
        <input type="hidden" name="_id" value={id} />
        <label>Person or group<select name="principal" required defaultValue="">
          <option value="" disabled>Select…</option>
          <optgroup label="Named people">{data.users.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.display_name}{u.affiliation ? ` (${u.affiliation})` : ""}</option>)}</optgroup>
          <optgroup label="Groups">{data.groups.map((g) => <option key={g.id} value={`group:${g.id}`}>{g.name} [{g.kind}]</option>)}</optgroup>
        </select></label>
        <label>Level<select name="level"><option value="1">Read</option><option value="2">Edit</option><option value="3">Manage (can share)</option></select></label>
        <button type="submit">Grant</button>
      </form>
      <h2>Disclosure settings</h2>
      <p className="small muted">Redaction and anonymisation are explicit editorial steps, not flags. Permission to share a source does not imply permission to publish a derived claim.</p>
      <form action={setDisclosure} className="card">
        <input type="hidden" name="_id" value={id} />
        <div className="form-grid">
          <div className="field"><label htmlFor="al">Access label</label><select id="al" name="access_level" defaultValue={meta.access_level}><option value="internal">Internal – research team</option><option value="community">Contributor community</option><option value="restricted">Restricted – named recipients</option></select><span className="help">Describes the intended audience; grants above are what is enforced.</span></div>
          <div className="field"><label htmlFor="ap">Attribution permission</label><select id="ap" name="attribution_permission" defaultValue={meta.attribution_permission}><option value="not_granted">Not granted</option><option value="granted">Granted</option><option value="not_applicable">Not applicable</option></select></div>
          <div className="field"><label htmlFor="dp">Derived-publication permission</label><select id="dp" name="derived_publication_permission" defaultValue={meta.derived_publication_permission}><option value="not_granted">Not granted</option><option value="granted">Granted</option><option value="not_applicable">Not applicable (independent public-source finding)</option></select></div>
        </div>
        <div className="actions"><button type="submit">Save disclosure settings</button></div>
      </form>
    </>
  );
}
