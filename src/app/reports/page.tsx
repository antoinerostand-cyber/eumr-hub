import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { fmtDate } from "@/components/ui";

export default async function ReportsIndex() {
  const user = await requireUser();
  const { snaps, issues, orgs } = await withUser(user.id, async (db) => ({
    snaps: (await db.query(`select s.code, s.title, s.template, s.audience, r.created_at from app.report_snapshots s join app.records r on r.id = s.id order by r.created_at desc`)).rows,
    issues: (await db.query(`select code, title from app.issues where workspace = app.current_ws() and active order by code`)).rows,
    orgs: (await db.query(`select code, name from app.organisations where workspace = app.current_ws() order by name`)).rows,
  }));
  return (
    <>
      <h1>Reports</h1>
      <p className="lede">Deterministic reports generated from authorised structured data (no AI). Each report states scope, status, as-of date, provisional findings and limitations. Public exports are disabled; only approved public releases could ever be published.</p>
      <div className="card" id="register-export">
        <h3>Full register (Excel, v04 format)</h3>
        <p className="small">The platform is the reference. This downloads a copy of the whole register in the same workbook format as the v04 tracker
          (same sheets and columns, plus every monthly review): issues, active and historical questions, crosswalk, monthly history, dictionaries,
          stakeholder roles, organisations, solutions and sources. Only records you are allowed to read are included. Re-importing it changes nothing.</p>
        <a className="btn" href="/export/register" download>Download the register (.xlsx)</a>
      </div>
      <div className="grid2">
        <div className="card"><h3><Link href="/charts?c=1&c=6&c=8&c=9">Monthly report</Link></h3><p className="small">Status of each question, deadline timeline (back-planning) and steps by month of the year plan, changes validated this month, with the key messages. Choose the month, then “Print / Save as PDF”.</p></div>
        <div className="card"><h3><Link href="/reports/executive">Executive report</Link></h3><p className="small">Issue overview, community breakdown, pilot progress, critical gaps and actions. No compliance percentage.</p></div>
        <div className="card"><h3>One-page issue brief</h3>
          <form action="/reports/go" method="get" className="filters"><label>Issue<select name="issue">{issues.map((i) => <option key={i.code} value={i.code}>#{i.code} {i.title}</option>)}</select></label><button type="submit">Open</button></form></div>
        <div className="card"><h3>Organisation / meeting brief</h3>
          <form action="/reports/go" method="get" className="filters"><label>Organisation<select name="org">{orgs.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</select></label><button type="submit">Open</button></form></div>
        <div className="card"><h3>Table exports</h3><p className="small">CSV / XLSX buttons on Issues, Solutions, Evidence, Organisations, Regulations and Actions export the filtered authorised view, preserving IDs and leading zeros.</p></div>
      </div>
      <h2>Saved snapshots (visible only if you can read every included record)</h2>
      {snaps.length ? <ul>{snaps.map((s) => <li key={s.code}><Link href={`/reports/snapshots/${s.code}`}>{s.code} {s.title}</Link> <span className="small muted">{fmtDate(s.created_at)} · {s.audience}</span></li>)}</ul> : <p className="unknown">No snapshots yet.</p>}
    </>
  );
}
