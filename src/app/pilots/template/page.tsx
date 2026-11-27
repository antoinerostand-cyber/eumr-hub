import { requireUser } from "@/lib/auth";

const SECTIONS: [string, string[]][] = [
  ["1. Use case and legal requirement", ["Issues and sub-issues tested", "Legal provision(s) and intended use case", "Product, chain configuration, geography, reporting period, scope", "Success criteria agreed before the test"]],
  ["2. Evidence and data", ["Evidence and data completeness", "Volume reconciliation", "Chain of title", "Independent assurance", "Registry controls", "Exceptions and uncertainties"]],
  ["3. Outcomes", ["Observed outcomes vs expected", "Costs and operational constraints", "Technical success (separately from acceptance)", "Competent-authority decision: written decision, authority, date, scope, conditions (only when available and authorised)"]],
  ["4. Replication", ["Other providers", "Other products", "Other Member States", "More complex chains", "Unresolved gaps and failure modes"]],
  ["5. Environmental effectiveness", ["Actual reductions measured / claimed / unknown", "Baseline and counterfactual", "Reshuffling and double-counting risk"]],
];

export default async function Template() {
  await requireUser();
  return (
    <div className="report">
      <div className="masthead"><div className="rp">PILOT ASSESSMENT TEMPLATE</div><div className="tag">Standard pilot record (methodology §4) · print or save as PDF</div></div>
      <p className="small">Pilot ID: ________ Title: ____________________________________ Assessor: ____________ Date: ________ Conflict declared: ☐ none ☐ yes (describe)</p>
      {SECTIONS.map(([h, items]) => (
        <section key={h}>
          <h2>{h}</h2>
          <table><tbody>{items.map((i) => <tr key={i}><th style={{ width: "40%" }}>{i}</th><td style={{ height: 42 }}></td></tr>)}</tbody></table>
        </section>
      ))}
      <p className="small muted">Report unresolved gaps and failure modes, not only positive results. A pilot is not evidence of regulatory approval or of applicability to unknown-origin volumes.</p>
    </div>
  );
}
