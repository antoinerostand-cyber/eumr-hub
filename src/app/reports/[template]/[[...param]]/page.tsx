import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { buildReport } from "@/lib/reports";
import { loadVocab } from "@/lib/vocab";
import { ReportView } from "@/components/report";
import { saveReportSnapshot } from "@/server/actions";
import { Flash, type SP } from "@/components/ui";

export default async function LiveReport({ params, searchParams }: { params: Promise<{ template: string; param?: string[] }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { template, param } = await params;
  const sp = await searchParams;
  if (!["issue", "executive", "organisation"].includes(template)) notFound();
  const p = param?.[0] ?? "";
  const { report, v } = await withUser(user.id, async (db) => ({ report: await buildReport(db, template, p), v: await loadVocab(db) }));
  if (!report) notFound();
  const audience = typeof sp.audience === "string" && sp.audience ? sp.audience : "Internal – named recipients";
  const here = `/reports/${template}${p ? `/${p}` : ""}`;
  return (
    <>
      <div className="no-print">
        <p className="small"><Link href="/reports">Reports</Link></p>
        <Flash sp={sp} />
        <p className="notice">Preview generated from current authorised database values. Use your browser’s Print → Save as PDF for a print-ready copy, or save a dated snapshot (restricted to you; it cannot be opened by anyone lacking access to every included record).</p>
        <details><summary>Save dated snapshot</summary>
          <form action={saveReportSnapshot} className="card">
            <input type="hidden" name="template" value={template} /><input type="hidden" name="param" value={p} /><input type="hidden" name="_return" value={here} />
            <div className="form-grid">
              <div className="field"><label htmlFor="t">Title</label><input id="t" name="title" defaultValue={report.title} /></div>
              <div className="field"><label htmlFor="a">Audience</label><input id="a" name="audience" defaultValue={audience} /></div>
              <div className="field wide"><label htmlFor="n">Editor-controlled narrative (optional)</label><textarea id="n" name="narrative" /></div>
            </div>
            <div className="actions"><button type="submit">Save snapshot</button></div>
          </form>
        </details>
        <p className="small muted">Includes {report.recordIds.length} records.</p>
      </div>
      <ReportView report={report} v={v} audience={audience} />
    </>
  );
}
