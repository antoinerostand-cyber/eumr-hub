import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { chartData } from "@/lib/charts";
import { loadVocab } from "@/lib/vocab";
import { ReadinessMap, storyLines, SubIssueReadiness } from "@/components/charts";
import { PrintButton } from "@/components/PrintButton";
import { actorRows } from "@/lib/actors";
import { actorStories, Bottlenecks, FamilyReadiness, RoleMatrix } from "@/components/actors";
import { fmtDate, type SP } from "@/components/ui";

const CHARTS = [
  { id: "1", title: "Readiness map: where do solutions stand?", key: "map" },
  { id: "2", title: "Sub-question readiness by lead community", key: "sub" },
  { id: "3", title: "Actors: who plays which role?", key: "actRoles" },
  { id: "4", title: "Actors: how advanced are the questions each family is involved in?", key: "actReady" },
  { id: "5", title: "Actors: who holds the key to the blocked questions?", key: "actBlock" },
] as const;

export default async function ChartsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const chosen = ([] as string[]).concat(sp.c ?? []);
  const include = new Set(chosen.length ? chosen : CHARTS.map((c) => c.id));
  const subtitle = typeof sp.subtitle === "string" ? sp.subtitle.slice(0, 200) : "";
  const { d, v, rows } = await withUser(user.id, async (db) => ({ d: await chartData(db), v: await loadVocab(db), rows: await actorRows(db) }));
  const as = actorStories(d, rows);
  const story: Record<string, string> = { ...storyLines(d), actRoles: as.matrix, actReady: as.readiness, actBlock: as.bottleneck };
  const body: Record<string, React.ReactNode> = {
    "1": <ReadinessMap d={d} v={v} />,
    "2": <SubIssueReadiness d={d} v={v} />,
    "3": <RoleMatrix rows={rows} />,
    "4": <FamilyReadiness d={d} v={v} rows={rows} />,
    "5": <Bottlenecks d={d} rows={rows} />,
  };
  return (
    <div className="chart-pack">
      <div className="no-print">
        <h1>Charts</h1>
        <p className="lede">Evaluate each chart: does the sentence under its title tell a useful story for EDF? Keep the ones that do, untick the others, then print or save the selection as a PDF.</p>
        <form className="filters" method="get">
          <fieldset><legend className="small">Include in the PDF</legend>
            <div className="checks">{CHARTS.map((c) => <label key={c.id}><input type="checkbox" name="c" value={c.id} defaultChecked={include.has(c.id)} /> {c.id}. {c.title}</label>)}</div>
          </fieldset>
          <label>Subtitle for the PDF (optional)<input name="subtitle" defaultValue={subtitle} size={40} placeholder="e.g. Working session with EDF, December 2026" /></label>
          <button type="submit" className="secondary">Update selection</button>
          <PrintButton />
        </form>
        <p className="eval">In the print dialog choose “Save as PDF”, portrait, and tick “Background graphics” so the colours are kept. Data tables and these controls are left out of the PDF.</p>
      </div>

      <header className="report">
        <div className="masthead">
          <div className="rp">ROSTAND PARTNERS</div>
          <div className="tag">Strategic Advisory · AI • Space • Energy • Climate • Geopolitics</div>
        </div>
        <h2 style={{ border: 0, fontSize: "1.4rem" }}>EUMR implementation readiness — chart pack</h2>
        {subtitle && <p><strong>{subtitle}</strong></p>}
        <p className="small">Data as of {fmtDate(d.asOf)} · {d.issues.length} issues · source: EUMR implementation register (working framework) · generated for {user.displayName}</p>
        <div className="confidential">CONFIDENTIAL – for discussion. Provisional working assessment; not a legal compliance determination, regulatory approval or proof of emission reductions.</div>
        <h3>What the data says</h3>
        <ol className="key-messages">
          {CHARTS.filter((c) => include.has(c.id)).map((c) => <li key={c.id}><strong>{c.title}{/[?.]$/.test(c.title) ? "" : "."}</strong> {story[c.key]}</li>)}
        </ol>
        <p className="small muted">Each statement is computed from the register at the date above; see the following pages for the underlying charts.</p>
      </header>

      {CHARTS.filter((c) => include.has(c.id)).map((c, k) => (
        <section key={c.id} className={`chart-section ${k === 0 || c.id === "1" || c.id === "3" ? "pagebreak" : ""}`}>
          <h2>{c.id}. {c.title}</h2>
          <p className="story">{story[c.key]}</p>
          {body[c.id]}
        </section>
      ))}

      <section className="chart-section small muted">
        <h2>Notes</h2>
        <ul>
          <li>Readiness scale: Open → Candidate solutions → Under validation → Partially resolved → Resolved. It is an editorial judgement for a defined scope, not an average and not a compliance score.</li>
          <li>Counts include only records the author of this pack is authorised to see. An empty value means no linked record, not that no solution exists.</li>
          <li>Actor families are a provisional grouping of the register’s role map (suggested roles, not confirmed participation). Roles are defined per issue and apply to all its sub-questions. The grouping is listed on the Actors page.</li>
        </ul>
        <p className="no-print"><Link href="/">← Back to dashboard</Link></p>
      </section>
    </div>
  );
}
