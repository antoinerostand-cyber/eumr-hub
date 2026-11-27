import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { loadVocab } from "@/lib/vocab";

const DIMS: [string, string][] = [
  ["readiness", "Issue readiness"], ["maturity", "Solution maturity"], ["evidence_quality", "Evidence quality / type"],
  ["regulatory_status", "Regulatory status"], ["instrument_status", "Legal instrument status"], ["environmental_effect", "Environmental effectiveness"], ["coverage", "Solution ↔ issue coverage"],
];

export default async function About() {
  const user = await requireUser();
  const v = await withUser(user.id, (db) => loadVocab(db));
  return (
    <>
      <h1>Scope, method and status semantics</h1>
      <p className="lede">Open conclusions, controlled evidence, collaborative investigation. The platform is not a regulator, certification scheme, marketplace, emissions data vendor, lobby or scorecard. It does not certify compliance or issue environmental attributes.</p>
      <h2>Scope</h2>
      <p>Oil, natural gas and coal; EU operations, imports, and closed or abandoned assets. Obligations are distinguished by product, actor, supply-chain stage, geography and applicability date. Related traceability work (e.g. restrictions on Russian gas) is recorded as transferable precedent, not as an EUMR obligation.</p>
      <h2>Method</h2>
      <p>Break the implementation challenge into issues and sub-issues; identify and compare existing solutions worldwide; test them against operational evidence and regulatory requirements; share lessons; focus effort on remaining gaps. Negative results are documented as rigorously as positive ones. Readiness is scoped and is an editorial judgement — never an average of sub-issues and never a compliance finding.</p>
      <h2>Independent assessment dimensions</h2>
      <p className="small muted">Dimensions are never aggregated into a single score. Labels and definitions are editable configuration (coordinators).</p>
      {DIMS.map(([k, l]) => (
        <section key={k}>
          <h3>{l}</h3>
          <dl className="kv">{(v.get(k) ?? []).map((t) => [<dt key={t.code + "t"}>{t.label}</dt>, <dd key={t.code + "d"}>{t.definition ?? <span className="unknown">—</span>}</dd>])}</dl>
        </section>
      ))}
      <h2>Confidentiality levels</h2>
      <dl className="kv">
        <dt>Public</dt><dd>Only approved, sanitised releases in a separate read model. Disabled in this prototype.</dd>
        <dt>Contributor community</dt><dd>Explicitly authorised users or groups. No implicit access from holding an account.</dd>
        <dt>Restricted</dt><dd>Named recipients only — not automatically visible to sponsors, colleagues, coordinators or administrators.</dd>
      </dl>
    </>
  );
}
