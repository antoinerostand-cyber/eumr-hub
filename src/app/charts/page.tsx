import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { chartData } from "@/lib/charts";
import { loadVocab } from "@/lib/vocab";
import { CoverageTable, ImpactEffort, ReadinessByCommunity, ReadinessMap, storyLines, SubIssueReadiness } from "@/components/charts";
import { PrintButton } from "@/components/PrintButton";
import { fmtDate, type SP } from "@/components/ui";

const CHARTS = [
  { id: "0", title: "Readiness map: every issue and its sub-questions", key: "map" },
  { id: "1", title: "Issue readiness by lead community", key: "readiness" },
  { id: "2", title: "Impact and effort of the 22 issues", key: "impact" },
  { id: "3", title: "Sub-question readiness by lead community", key: "sub" },
  { id: "4", title: "Where evidence is missing: linked records per issue", key: "coverage" },
] as const;

export default async function ChartsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const chosen = ([] as string[]).concat(sp.c ?? []);
  const include = new Set(chosen.length ? chosen : CHARTS.map((c) => c.id));
  const subtitle = typeof sp.subtitle === "string" ? sp.subtitle.slice(0, 200) : "";
  const { d, v } = await withUser(user.id, async (db) => ({ d: await chartData(db), v: await loadVocab(db) }));
  const story = storyLines(d);
  const body: Record<string, React.ReactNode> = {
    "0": <ReadinessMap d={d} v={v} />,
    "1": <ReadinessByCommunity d={d} v={v} />,
    "2": <ImpactEffort d={d} v={v} />,
    "3": <SubIssueReadiness d={d} v={v} />,
    "4": <CoverageTable d={d} />,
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
          {CHARTS.filter((c) => include.has(c.id)).map((c) => <li key={c.id}><strong>{c.title}.</strong> {story[c.key]}</li>)}
        </ol>
        <p className="small muted">Each statement is computed from the register at the date above; see the following pages for the underlying charts.</p>
      </header>

      {CHARTS.filter((c) => include.has(c.id)).map((c, k) => (
        <section key={c.id} className={`chart-section ${k === 0 || c.id === "4" || c.id === "1" ? "pagebreak" : ""}`}>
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
          <li>Impact and effort are the register’s 1–4 ordinal inputs; scale definitions remain to be confirmed.</li>
        </ul>
        <p className="no-print"><Link href="/">← Back to dashboard</Link></p>
      </section>
    </div>
  );
}
