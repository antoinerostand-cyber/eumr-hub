import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { loadVocab } from "@/lib/vocab";
import { ReportView } from "@/components/report";
import type { Report } from "@/lib/reports";

export default async function SnapshotPage({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireUser();
  const { code } = await params;
  const data = await withUser(user.id, async (db) => {
    // RLS: returns nothing unless the viewer can read the snapshot AND every included record
    const s = (await db.query("select s.*, r.id as rid from app.report_snapshots s join app.records r on r.id = s.id where s.code = $1", [code])).rows[0];
    if (!s) return null;
    return { s, v: await loadVocab(db) };
  });
  if (!data) notFound();
  const content = data.s.content as Report & { narrative?: string };
  return (
    <>
      <p className="small no-print"><Link href="/reports">Reports</Link> · <Link href={`/records/${data.s.rid}/sharing`}>Sharing</Link> · Frozen snapshot: values do not change when records are later edited.</p>
      <ReportView report={content} v={data.v} audience={data.s.audience} narrative={content.narrative} snapshot={data.s.code} />
    </>
  );
}
