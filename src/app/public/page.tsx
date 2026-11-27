import Link from "next/link";
import { notFound } from "next/navigation";
import { publicPool } from "@/lib/db";

/** Public library: reads ONLY the sanitised pub schema through the eumr_public role. Disabled unless PUBLIC_SITE_ENABLED=true. */
export default async function PublicHome() {
  if (process.env.PUBLIC_SITE_ENABLED !== "true") notFound();
  const releases = (await publicPool().query("select release_code, title, summary, as_of, kind from pub.releases order by published_at desc")).rows;
  return (
    <>
      <h1>EUMR implementation – public releases</h1>
      <p className="lede">Approved, sanitised releases only. Provisional working framework; not a compliance determination.</p>
      {releases.length ? <ul>{releases.map((r) => <li key={r.release_code}><Link href={`/public/releases/${r.release_code}`}>{r.title}</Link> <span className="small muted">as of {new Date(r.as_of).toISOString().slice(0, 10)}</span></li>)}</ul> : <p className="unknown">No public releases.</p>}
    </>
  );
}
