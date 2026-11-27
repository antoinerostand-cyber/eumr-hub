import { notFound, redirect } from "next/navigation";
import { canCreate, requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { ENTITIES } from "@/lib/entities";
import { options } from "@/lib/queries";
import { loadVocab } from "@/lib/vocab";
import { EntityForm } from "@/components/forms";
import { Flash, type SP } from "@/components/ui";

const LINKABLE = new Set(["evidence", "solution", "pilot", "precedent"]);

export default async function NewPage({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (!canCreate(user)) redirect("/?denied=1");
  const { type } = await params;
  const sp = await searchParams;
  const spec = ENTITIES[type];
  if (!spec || type === "challenge") notFound();
  const preIssue = typeof sp.issue === "string" ? sp.issue : undefined;
  const { v, issues, communities, sources } = await withUser(user.id, async (db) => ({
    v: await loadVocab(db), issues: await options(db, "issue"), communities: await options(db, "community"), sources: await options(db, "source"),
  }));
  const pre = issues.filter((o) => preIssue && o.label.startsWith(preIssue + " "));
  const extra = LINKABLE.has(type) ? (
    <>
      <fieldset className="field wide">
        <legend>Link to issues (one record, several links – no duplication)</legend>
        <div className="checks">
          {issues.map((o) => <label key={o.id}><input type="checkbox" name="_link_issue" value={o.id} defaultChecked={pre.some((p) => p.id === o.id)} /> {o.label}</label>)}
        </div>
        {type === "evidence" && (
          <label style={{ marginTop: 6, display: "block" }}>Stance towards the linked issues{" "}
            <select name="_stance" defaultValue="context"><option value="context">Context</option><option value="supports">Supports</option><option value="contradicts">Contradicts</option></select>
          </label>
        )}
      </fieldset>
      {(type === "evidence" || type === "solution") && (
        <div className="field wide">
          <label htmlFor="ls">Sources (hold Ctrl/Cmd to select several)</label>
          <select id="ls" name="_link_source" multiple size={8}>{sources.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          <label htmlFor="loc">Exact locator in the source(s)</label><input id="loc" name="_locator" />
        </div>
      )}
    </>
  ) : null;
  return (
    <>
      <h1>New {spec.label.toLowerCase()}</h1>
      <p className="lede">Records are private by default. A permanent ID is assigned on save and never recycled. Record unknowns as unknown rather than estimating.</p>
      <Flash sp={sp} />
      <EntityForm spec={spec} v={v} opts={{ issue: issues, community: communities, __preselectIssue: pre }} returnTo={`/new/${type}${preIssue ? `?issue=${preIssue}` : ""}`} extra={extra} />
    </>
  );
}
