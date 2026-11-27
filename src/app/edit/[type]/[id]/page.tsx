import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { ENTITIES } from "@/lib/entities";
import { options, recordMeta } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { EntityForm } from "@/components/forms";
import { Flash, type SP } from "@/components/ui";

export default async function EditPage({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { type, id } = await params;
  const sp = await searchParams;
  const spec = ENTITIES[type];
  if (!spec || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withUser(user.id, async (db) => {
    const r = await db.query(`select * from app.${spec.table} where id = $1`, [id]);
    if (!r.rowCount) return null;
    return { record: r.rows[0], meta: await recordMeta(db, id), v: await loadVocab(db), issues: await options(db, "issue"), communities: await options(db, "community") };
  });
  if (!data) notFound();
  const canEdit = Number(data.meta?.my_level) >= 2;
  const code = data.record.code as string | undefined;
  return (
    <>
      <p className="small">{code && <Link href={spec.path(code)}>← back to {code}</Link>}</p>
      <h1>Edit {spec.label.toLowerCase()} {code && <span className="code">{code}</span>}</h1>
      {!canEdit && <p className="flash err">You have read-only access to this record. Saving will be refused.</p>}
      <p className="lede">Changes are versioned (previous values are kept in the record history) and never silently overwrite approved assessments. Readiness changes require a rationale.</p>
      <Flash sp={sp} />
      <EntityForm spec={spec} record={data.record} v={data.v} opts={{ issue: data.issues, community: data.communities }} returnTo={`/edit/${type}/${id}`} />
    </>
  );
}
