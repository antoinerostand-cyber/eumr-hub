import { notFound } from "next/navigation";
import { publicPool } from "@/lib/db";

export default async function PublicRelease({ params }: { params: Promise<{ code: string }> }) {
  if (process.env.PUBLIC_SITE_ENABLED !== "true") notFound();
  const { code } = await params;
  const rel = (await publicPool().query("select id, title, summary, as_of from pub.releases where release_code = $1", [code])).rows[0];
  if (!rel) notFound();
  const items = (await publicPool().query("select item_code, title, body from pub.release_items where release_id = $1 order by sort_order", [rel.id])).rows;
  return (
    <>
      <h1>{rel.title}</h1>
      <p className="lede">{rel.summary} · as of {new Date(rel.as_of).toISOString().slice(0, 10)}</p>
      <table><thead><tr><th>ID</th><th>Issue</th><th>Lead community</th><th>Definition</th></tr></thead>
        <tbody>{items.map((i) => <tr key={i.item_code}><td className="code">{i.item_code}</td><td>{i.title}</td><td>{i.body.community}</td><td>{i.body.definition}</td></tr>)}</tbody></table>
    </>
  );
}
