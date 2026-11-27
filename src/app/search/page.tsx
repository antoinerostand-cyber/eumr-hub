import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { search } from "@/lib/queries";
import { Empty, type SP } from "@/components/ui";

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 200) : "";
  const results = q ? await withUser(user.id, (db) => search(db, q)) : [];
  return (
    <>
      <h1>Search</h1>
      <p className="lede">Full-text search across records you are authorised to read. Restricted records you cannot read are never counted or suggested.</p>
      <form className="filters" method="get"><label>Query<input name="q" defaultValue={q} autoFocus /></label><button type="submit">Search</button></form>
      {q && (results.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Type</th><th>ID</th><th>Title</th></tr></thead>
          <tbody>{results.map((r) => <tr key={r.kind + r.code}><td>{r.kind}</td><td className="code"><Link href={r.href}>{r.code}</Link></td><td><Link href={r.href}>{r.title}</Link></td></tr>)}</tbody>
        </table></div>
      ) : <Empty>No accessible results.</Empty>)}
    </>
  );
}
