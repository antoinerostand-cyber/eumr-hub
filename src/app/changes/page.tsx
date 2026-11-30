import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { changesSince } from "@/lib/changes";
import { Empty, type SP } from "@/components/ui";

const fmt = (v: unknown) => {
  if (v == null || v === "") return "—";
  const s = Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > 400 ? s.slice(0, 400) + "…" : s;
};

export default async function ChangesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const def = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const since = typeof sp.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.since) ? sp.since : def;
  const includeImports = sp.imports === "1";
  const { entries, truncated } = await withUser(user.id, (db) => changesSince(db, since, { includeImports }));
  const created = entries.filter((e) => e.kind === "created").length;
  const byTable = Object.entries(entries.reduce<Record<string, number>>((a, e) => ({ ...a, [e.table]: (a[e.table] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <h1>Changes since {since}</h1>
      <p className="lede">Every edit made in the platform is versioned. This page lists records created and fields changed since a date, with
        before/after values. You only see changes to records you are allowed to read.</p>
      <form method="get" className="filters">
        <label>Since <input type="date" name="since" defaultValue={since} /></label>
        <label><input type="checkbox" name="imports" value="1" defaultChecked={includeImports} /> include workbook imports</label>
        <button type="submit">Show</button>
      </form>
      <p><strong>{entries.length}</strong> changes · {created} created · {entries.length - created} updated
        {byTable.length > 0 && <span className="small muted"> — {byTable.map(([t, n]) => `${t.replaceAll("_", " ")} ${n}`).join(" · ")}</span>}
        {truncated && <span className="flash err"> List truncated: choose a later date.</span>}</p>
      {entries.length ? entries.map((e, k) => (
        <div className="card" key={k} style={{ marginBottom: 8 }}>
          <p className="small"><strong>{e.at.slice(0, 16).replace("T", " ")}</strong> · {e.who} · <span className="badge">{e.kind}</span> {e.table.replaceAll("_", " ")} ·{" "}
            <Link href={e.href}>{e.label}</Link> · <Link href={`/records/${e.recordId}/history`}>full history</Link></p>
          {e.fields.length > 0 && (
            <div className="table-wrap"><table><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{e.fields.map((f) => <tr key={f.field}><td className="code">{f.field}</td><td className="small" style={{ background: "#fdf0f0" }}>{fmt(f.before)}</td><td className="small" style={{ background: "#eef8f0" }}>{fmt(f.after)}</td></tr>)}</tbody></table></div>
          )}
        </div>
      )) : <Empty>No changes since {since}.</Empty>}
    </>
  );
}
