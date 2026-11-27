import { requireRole } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { approvePublication, proposeTaxonomyRelease, publishRelease, withdrawRelease } from "@/server/actions";
import { Flash, type SP } from "@/components/ui";

export default async function PublishingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("publisher");
  const sp = await searchParams;
  const data = await withUser(user.id, async (db) => ({
    issues: (await db.query(`select i.id, i.code, i.title, r.derived_publication_permission from app.issues i join app.records r on r.id = i.id order by i.code`)).rows,
    requests: (await db.query(`select p.*, r.owner_user_id, (select count(distinct a.approver_id) from app.publication_approvals a where a.request_id = p.id)::int as approvals,
        exists (select 1 from app.publication_approvals a where a.request_id = p.id and a.approver_id = app.current_user_id()) as i_approved
      from app.publication_requests p join app.records r on r.id = p.id order by p.code desc`)).rows,
  }));
  const enabled = process.env.PUBLIC_SITE_ENABLED === "true";
  return (
    <>
      <h1>Publication workflow</h1>
      <p className="notice">Public pages are <strong>{enabled ? "ENABLED (test configuration)" : "disabled"}</strong>. Publishing copies an allow-listed, sanitised snapshot into a separate public read model; anonymous readers never query private tables. Two distinct publisher approvals are required, and every source record must carry derived-publication permission. Phase A supports taxonomy releases only (ID, title, lead community, definition).</p>
      <Flash sp={sp} />
      <h2>Propose a taxonomy release</h2>
      <form action={proposeTaxonomyRelease} className="card">
        <div className="form-grid">
          <div className="field"><label htmlFor="t">Title</label><input id="t" name="title" defaultValue="EUMR implementation issue taxonomy (working framework)" /></div>
          <div className="field"><label htmlFor="s">Public summary</label><input id="s" name="summary" /></div>
          <div className="field wide"><label htmlFor="r">Redaction / rights check notes</label><textarea id="r" name="redaction_notes" /></div>
          <fieldset className="field wide"><legend>Issues to include (only issues with derived-publication permission can be published)</legend>
            <div className="checks">{data.issues.map((i) => <label key={i.id}><input type="checkbox" name="issue" value={i.id} /> #{i.code} {i.title} {i.derived_publication_permission === "not_granted" && <span className="badge warn">no permission</span>}</label>)}</div>
          </fieldset>
        </div>
        <div className="actions"><button type="submit">Propose release (preview below)</button></div>
      </form>
      <h2>Release requests</h2>
      {data.requests.map((r) => (
        <div key={r.id} className="card" style={{ marginBottom: 10 }}>
          <h3>{r.code} {r.title} <span className="badge">{r.status}</span> <span className="small muted">{r.approvals}/2 approvals</span></h3>
          <details><summary>Preview exact public payload</summary><pre className="small" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(r.payload, null, 2)}</pre></details>
          <div className="actions">
            {!r.i_approved && ["proposed", "approved"].includes(r.status) && (
              <form action={approvePublication} className="filters"><input type="hidden" name="_id" value={r.id} /><label>Approval statement<input name="statement" required placeholder="Checked rights, consent, indirect identification" /></label><button type="submit">Approve</button></form>
            )}
            {r.owner_user_id === user.id && ["proposed", "approved"].includes(r.status) && <form action={publishRelease}><input type="hidden" name="_id" value={r.id} /><button type="submit">Publish</button></form>}
            {r.owner_user_id === user.id && r.status === "published" && <form action={withdrawRelease}><input type="hidden" name="_id" value={r.id} /><button className="danger" type="submit">Withdraw</button></form>}
          </div>
        </div>
      ))}
    </>
  );
}
