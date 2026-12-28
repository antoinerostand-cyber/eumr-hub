"use client";
/* Forms that keep what was typed when the server refuses it (inputs are controlled; React resets uncontrolled ones after an action). */
import { useActionState, useState } from "react";
import { decideProposal, submitProposal } from "@/server/changeProposals";

type Choices = [string, string][];
const ErrorLine = ({ state }: { state: { error: string } | null }) => (state ? <p className="flash err" role="alert">{state.error}</p> : null);

function ValueInput({ id, name, value, set, choices }: { id: string; name: string; value: string; set: (v: string) => void; choices: Choices }) {
  return choices.length
    ? <select id={id} name={name} value={value} onChange={(e) => set(e.target.value)} required><option value="" disabled>Select…</option>{choices.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
    : <textarea id={id} name={name} value={value} onChange={(e) => set(e.target.value)} rows={Math.min(14, 3 + Math.ceil(value.length / 110))} required />;
}

export function SubmitForm({ kind, target, field, initial, choices }: { kind: string; target: string; field: string; initial: string; choices: Choices }) {
  const [state, action, busy] = useActionState(submitProposal, null);
  const [f, setF] = useState({ value: initial, rationale: "", sources: "", interest: "", minor: false });
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  return (
    <form action={action} className="card">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="target" value={target} /><input type="hidden" name="field" value={field} />
      <ErrorLine state={state} />
      <div className="form-grid">
        <div className="field wide"><label htmlFor="p-value">{field === "other" ? "Your suggestion *" : choices.length ? "Proposed value *" : "Proposed text * (edit the current text directly)"}</label>
          <ValueInput id="p-value" name="value" value={f.value} set={set("value")} choices={choices} /></div>
        <div className="field wide"><label htmlFor="p-why">Why this change is needed *</label><textarea id="p-why" name="rationale" value={f.rationale} onChange={(e) => set("rationale")(e.target.value)} required /></div>
        <div className="field wide"><label htmlFor="p-src">Sources (one per line, with links where possible)</label><textarea id="p-src" name="sources" value={f.sources} onChange={(e) => set("sources")(e.target.value)} /></div>
        <div className="field wide"><label htmlFor="p-int">Interest to declare (for example: your organisation sells or uses the solution)</label><input id="p-int" name="interest" value={f.interest} onChange={(e) => set("interest")(e.target.value)} /></div>
        {field !== "readiness" && <div className="field wide"><label style={{ fontWeight: 400 }}><input type="checkbox" name="minor" value="yes" checked={f.minor} onChange={(e) => set("minor")(e.target.checked)} /> Minor correction (typo, broken link, obvious error): it can be settled without waiting for the meeting</label></div>}
      </div>
      <div className="actions"><button type="submit" disabled={busy}>Send the proposal</button></div>
    </form>
  );
}

export function DecisionForm({ id, period, field, proposed, expected, choices, others, canFastTrack, acceptable }: {
  id: string; period: string; field: string; proposed: string; expected: string; choices: Choices; others: { id: string; code: string }[]; canFastTrack: boolean; acceptable: boolean;
}) {
  const [state, action, busy] = useActionState(decideProposal, null);
  const [final, setFinal] = useState(proposed);
  const [reason, setReason] = useState("");
  const [merge, setMerge] = useState<string[]>([]);
  const [fast, setFast] = useState(canFastTrack);
  // set here because the name and value of the pressed button do not reach an action wrapped by useActionState
  const as = (decision: string) => (form: FormData) => { form.set("decision", decision); action(form); };
  return (
    <form className="decision-form">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="period" value={period} /><input type="hidden" name="expected" value={expected} />
      <ErrorLine state={state} />
      {acceptable && <div className="field"><label htmlFor={`final-${id}`}>{field === "other" ? "Suggestion retained" : "Value retained if accepted"} (you can change it)</label>
        <ValueInput id={`final-${id}`} name="final" value={final} set={setFinal} choices={choices} /></div>}
      <div className="field"><label htmlFor={`reason-${id}`}>Reason for the decision * <span className="help">read by the author, and printed in the monthly report if accepted</span></label>
        <textarea id={`reason-${id}`} name="reason" value={reason} onChange={(e) => setReason(e.target.value)} required /></div>
      {acceptable && others.length > 0 && <fieldset><legend className="small">If accepted, this decision also settles:</legend><div className="checks">
        {others.map((o) => <label key={o.id}><input type="checkbox" name="merge" value={o.id} checked={merge.includes(o.id)} onChange={(e) => setMerge((m) => (e.target.checked ? [...m, o.id] : m.filter((x) => x !== o.id)))} /> {o.code}</label>)}</div></fieldset>}
      {canFastTrack && <label className="small"><input type="checkbox" name="fast_track" value="yes" checked={fast} onChange={(e) => setFast(e.target.checked)} /> Settled as a minor correction, outside the meeting</label>}
      <div className="actions">
        {acceptable && <button type="submit" formAction={as("accept")} disabled={busy}>{field === "other" ? "Accept" : "Accept and apply"}</button>}
        <button type="submit" formAction={as("reject")} className="secondary" disabled={busy}>Do not retain</button>
        <button type="submit" formAction={as("defer")} className="secondary" disabled={busy}>Postpone to next month</button>
      </div>
    </form>
  );
}
