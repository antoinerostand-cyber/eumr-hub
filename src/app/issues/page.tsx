import Link from "next/link";
import { requireUser, canCreate } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { listCommunities, listIssues, subIssuesFor } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { filtersFrom, Flash, qs, Readiness, VBadge, type SP } from "@/components/ui";

const ISSUE_FILTERS = ["community", "readiness", "impact", "effort", "review", "q", "sort", "regulatory", "maturity", "product", "codes"];

export default async function IssuesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = filtersFrom(sp, ISSUE_FILTERS);
  const { issues, subs, v, communities } = await withUser(user.id, async (db) => {
    const issues = await listIssues(db, f);
    return { issues, subs: await subIssuesFor(db, issues.map((i) => i.id)), v: await loadVocab(db), communities: await listCommunities(db) };
  });
  const expand = sp.expand === "1";
  const sel = (name: string, opts: [string, string][], label: string) => (
    <label>{label}
      <select name={name} defaultValue={f[name] ?? ""}><option value="">All</option>{opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select>
    </label>
  );
  return (
    <>
      <h1>Implementation issues</h1>
      <p className="lede">Working taxonomy of {issues.length} visible issues. IDs are permanent strings (leading zeros preserved). Readiness is provisional and scoped; impact and effort are the workbook’s 1–4 ordinal prioritisation inputs.</p>
      <Flash sp={sp} />
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={f.q ?? ""} placeholder="words or ID" /></label>
        {sel("community", communities.map((c) => [c.code, c.name]), "Lead community")}
        {sel("readiness", (v.get("readiness") ?? []).map((t) => [t.code, t.label]), "Readiness")}
        {sel("impact", [["4", "4"], ["3", "3"], ["2", "2"], ["1", "1"]], "Impact")}
        {sel("effort", [["4", "4"], ["3", "3"], ["2", "2"], ["1", "1"]], "Effort")}
        {sel("maturity", (v.get("maturity") ?? []).map((t) => [t.code, t.label]), "Sub-issue maturity")}
        {sel("regulatory", (v.get("regulatory_status") ?? []).map((t) => [t.code, t.label]), "Sub-issue regulatory status")}
        {sel("product", (v.get("product") ?? []).map((t) => [t.code, t.label]), "Product")}
        {sel("review", (v.get("review_status") ?? []).map((t) => [t.code, t.label]), "Review state")}
        {sel("sort", [["code", "ID"], ["community", "Community"], ["readiness", "Readiness"], ["impact", "Impact"], ["effort", "Effort"]], "Sort")}
        <label><span>Sub-issues</span><select name="expand" defaultValue={expand ? "1" : ""}><option value="">Collapsed</option><option value="1">Expanded</option></select></label>
        <button type="submit">Apply</button>
        <Link href="/issues">Reset</Link>
      </form>
      <div className="actions">
        <a className="btn secondary" href={`/export/issues${qs({ ...f, format: "csv" })}`}>Export CSV</a>
        <a className="btn secondary" href={`/export/issues${qs({ ...f, format: "xlsx" })}`}>Export XLSX</a>
        <a className="btn secondary" href={`/export/sub-issues${qs({ ...f, format: "xlsx" })}`}>Export sub-issues XLSX</a>
        <Link className="btn secondary" href="/issues/matrix">Impact–effort matrix (exploratory)</Link>
        {canCreate(user) && <Link className="btn" href="/new/issue">Propose new issue</Link>}
      </div>
      <form action="/issues/compare" method="get">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col"><span className="skip">Compare</span></th>
                <th scope="col">ID</th><th scope="col">Issue</th><th scope="col">Lead community</th><th scope="col">Readiness</th>
                <th scope="col" className="num">Impact</th><th scope="col" className="num">Effort</th>
                <th scope="col" className="num">Sub-issues</th><th scope="col" className="num">Solutions</th><th scope="col" className="num">Sources</th>
                <th scope="col" className="num">Evidence</th><th scope="col">What remains unproven</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => (
                <tr key={i.id}>
                  <td><input type="checkbox" name="c" value={i.code} aria-label={`Compare issue ${i.code}`} /></td>
                  <td className="code"><Link href={`/issues/${i.code}`}>{i.code}</Link></td>
                  <td>
                    <Link href={`/issues/${i.code}`}>{i.title}</Link>
                    <details open={expand}>
                      <summary className="small">{i.sub_count} sub-issue(s)</summary>
                      <ul className="small">
                        {subs.filter((s) => s.parent_issue_id === i.id).map((s) => (
                          <li key={s.id}><Link className="code" href={`/sub-issues/${s.code}`}>{s.code}</Link> {s.title} <Readiness v={v} code={s.readiness} /> <VBadge v={v} vocab="maturity" code={s.maturity} /></li>
                        ))}
                      </ul>
                    </details>
                  </td>
                  <td>{i.community}</td>
                  <td><Readiness v={v} code={i.readiness} approval={i.readiness_approval} /></td>
                  <td className="num">{i.impact ?? <span className="unknown">n/a</span>}</td>
                  <td className="num">{i.effort ?? <span className="unknown">n/a</span>}</td>
                  <td className="num">{i.sub_count}</td>
                  <td className="num">{i.solution_count ? <Link href={`/solutions?issue=${i.code}`}>{i.solution_count}</Link> : 0}</td>
                  <td className="num">{i.source_count ? <Link href={`/evidence?issue=${i.code}`}>{i.source_count}</Link> : 0}</td>
                  <td className="num">{i.evidence_count}</td>
                  <td className="small">{i.unproven}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions"><button type="submit" className="secondary">Compare selected issues</button></div>
      </form>
    </>
  );
}
