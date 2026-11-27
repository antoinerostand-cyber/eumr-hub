import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { chartData } from "@/lib/charts";
import { actorRows, FAMILIES } from "@/lib/actors";
import { loadVocab } from "@/lib/vocab";
import { actorStories, Bottlenecks, FamilyReadiness, RoleMatrix } from "@/components/actors";
import { PrintButton } from "@/components/PrintButton";

export default async function ActorsTrial() {
  const user = await requireUser();
  const { d, rows, v } = await withUser(user.id, async (db) => ({ d: await chartData(db), rows: await actorRows(db), v: await loadVocab(db) }));
  const st = actorStories(d, rows);
  const byFam = FAMILIES.map((f) => ({ f, tokens: [...new Set(rows.filter((r) => r.family === f.id).map((r) => r.token))].sort() }));
  return (
    <div className="chart-pack">
      <p className="small no-print"><Link href="/charts">← Charts</Link></p>
      <h1>Actor views — trials</h1>
      <p className="lede no-print">Three experimental ways to look at the actors. Tell Claude which one (if any) helps. Families are a provisional grouping of the workbook’s role map (list at the bottom).</p>
      <div className="no-print actions"><PrintButton /></div>

      <section className="chart-section">
        <h2>A. Who plays which role?</h2>
        <p className="story">{st.matrix}</p>
        <RoleMatrix rows={rows} />
      </section>
      <section className="chart-section">
        <h2>B. How advanced are the questions each family is involved in?</h2>
        <p className="story">{st.readiness}</p>
        <FamilyReadiness d={d} v={v} rows={rows} />
      </section>
      <section className="chart-section">
        <h2>C. Who holds the key to the blocked questions?</h2>
        <p className="story">{st.bottleneck}</p>
        <Bottlenecks d={d} rows={rows} />
      </section>
      <section className="chart-section small">
        <h2>How actors were grouped (provisional)</h2>
        <dl className="kv">{byFam.filter((x) => x.tokens.length).map((x) => [<dt key={x.f.id + "t"}>{x.f.label}</dt>, <dd key={x.f.id + "d"}>{x.tokens.join(" · ")}</dd>])}</dl>
      </section>
    </div>
  );
}
