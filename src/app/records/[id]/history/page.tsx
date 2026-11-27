import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { recordMeta } from "@/lib/queries";
import { Empty } from "@/components/ui";

const HIDDEN = new Set(["fts", "id"]);

export default async function HistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withUser(user.id, async (db) => {
    const meta = await recordMeta(db, id);
    if (!meta) return null;
    const revs = (await db.query(`select v.id, v.at, v.table_name, v.old_row, v.new_row, u.display_name from app.revisions v left join app.users u on u.id = v.actor_id where v.record_id = $1 order by v.at desc`, [id])).rows;
    const events = (await db.query(`select a.at, a.action, a.details, u.display_name from app.audit_events a left join app.users u on u.id = a.actor_id where a.record_id = $1 order by a.at desc limit 100`, [id])).rows;
    return { meta, revs, events };
  });
  if (!data) notFound();
  return (
    <>
      <h1>Record history</h1>
      <p className="lede">Type {data.meta.record_type}. Changes are append-only; no silent destructive edits.</p>
      <h2>Field changes ({data.revs.length})</h2>
      {data.revs.length ? data.revs.map((r) => {
        const keys = Object.keys(r.new_row ?? {}).filter((k) => !HIDDEN.has(k) && JSON.stringify(r.old_row?.[k]) !== JSON.stringify(r.new_row?.[k]));
        return (
          <div className="card" key={r.id} style={{ marginBottom: 8 }}>
            <p className="small"><strong>{new Date(r.at).toISOString().slice(0, 16).replace("T", " ")}</strong> · {r.display_name ?? "system import"} · {r.table_name}</p>
            <table><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{keys.map((k) => <tr key={k}><td className="code">{k}</td><td className="small" style={{ background: "#fdf0f0" }}>{fmt(r.old_row?.[k])}</td><td className="small" style={{ background: "#eef8f0" }}>{fmt(r.new_row?.[k])}</td></tr>)}</tbody></table>
          </div>
        );
      }) : <Empty>No changes since creation.</Empty>}
      <h2>Audit events</h2>
      <ul className="small">{data.events.map((e, i) => <li key={i}>{new Date(e.at).toISOString().slice(0, 16).replace("T", " ")} · {e.display_name ?? "system"} · {e.action} {e.details?.changed_fields ? `(${(e.details.changed_fields as string[]).join(", ")})` : ""}</li>)}</ul>
    </>
  );
}

function fmt(v: unknown) {
  if (v == null || v === "") return "—";
  return Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
}
