import { addLink, removeLink, saveEntity, setReviewStatus } from "@/server/actions";
import type { EntitySpec, Field } from "@/lib/entities";
import { LINKS } from "@/lib/links";
import type { VocabMap } from "@/lib/vocab";
import { Access, fmtDate } from "./ui";
import Link from "next/link";

type Opt = { id: string; label: string };

function FieldInput({ f, value, v, opts }: { f: Field; value: unknown; v: VocabMap; opts: Record<string, Opt[]> }) {
  const id = `f-${f.name}`;
  const str = value == null ? "" : String(value);
  switch (f.kind) {
    case "textarea":
      return <textarea id={id} name={f.name} defaultValue={str} required={f.required} rows={3} />;
    case "ordinal":
      return (
        <select id={id} name={f.name} defaultValue={str}>
          <option value="">Not assessed</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      );
    case "vocab":
      return (
        <select id={id} name={f.name} defaultValue={str}>
          <option value="">{f.name === "readiness" || f.name === "maturity" || f.name === "regulatory_status" ? "Not assessed" : "—"}</option>
          {(v.get(f.vocab!) ?? []).filter((t) => t.code !== "not_assessed").map((t) => <option key={t.code} value={t.code} title={t.definition ?? undefined}>{t.label}</option>)}
        </select>
      );
    case "vocabMulti": {
      const cur = new Set(Array.isArray(value) ? (value as string[]) : []);
      return (
        <div className="checks" role="group" aria-labelledby={`${id}-l`}>
          {(v.get(f.vocab!) ?? []).filter((t) => t.code !== "not_assessed").map((t) => (
            <label key={t.code}><input type="checkbox" name={f.name} value={t.code} defaultChecked={cur.has(t.code)} /> {t.label}</label>
          ))}
        </div>
      );
    }
    case "select":
      return (
        <select id={id} name={f.name} defaultValue={str}>
          {f.options!.map(([val, l]) => <option key={val} value={val}>{l}</option>)}
        </select>
      );
    case "date":
      return <input id={id} type="date" name={f.name} defaultValue={value ? fmtDate(value as string) : ""} />;
    case "bool":
      return <input id={id} type="checkbox" name={f.name} defaultChecked={!!value} />;
    case "url":
      return <input id={id} type="url" name={f.name} defaultValue={str} placeholder="https://" />;
    case "list":
      return <input id={id} name={f.name} defaultValue={Array.isArray(value) ? (value as string[]).join(", ") : ""} />;
    case "community": case "issue": {
      const list = opts[f.kind] ?? [];
      return (
        <select id={id} name={f.name} defaultValue={str} required={f.required}>
          <option value="">—</option>
          {list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      );
    }
    default:
      return <input id={id} name={f.name} defaultValue={str} required={f.required} />;
  }
}

export function EntityForm({ spec, record, v, opts, returnTo, extra }: {
  spec: EntitySpec; record?: Record<string, unknown> | null; v: VocabMap; opts: Record<string, Opt[]>; returnTo: string; extra?: React.ReactNode;
}) {
  const isCreate = !record;
  return (
    <form action={saveEntity}>
      <input type="hidden" name="_type" value={spec.type} />
      <input type="hidden" name="_id" value={(record?.id as string) ?? ""} />
      <input type="hidden" name="_return" value={returnTo} />
      <div className="form-grid">
        {spec.fields.filter((f) => !(f.createOnly && !isCreate)).map((f) => (
          <div key={f.name} className={`field ${f.kind === "textarea" || f.kind === "vocabMulti" ? "wide" : ""}`}>
            <label htmlFor={`f-${f.name}`} id={`f-${f.name}-l`}>{f.label}{f.required && " *"}</label>
            <FieldInput f={f} value={record?.[f.name] ?? (isCreate ? defaultFor(f, opts) : null)} v={v} opts={opts} />
            {f.help && <span className="help">{f.help}</span>}
          </div>
        ))}
        {!isCreate && (spec.type === "issue" || spec.type === "sub_issue") && (
          <>
            <div className="field wide">
              <label htmlFor="rr">Rationale for a readiness change (required if readiness changes; recorded in assessment history)</label>
              <textarea id="rr" name="_readiness_rationale" />
            </div>
            <div className="field"><label htmlFor="rs">Scope of the readiness judgement</label><input id="rs" name="_readiness_scope" /></div>
          </>
        )}
        {isCreate && (
          <fieldset className="field wide">
            <legend>Access (deny by default; you can add named recipients afterwards)</legend>
            <label><input type="radio" name="_sharing" value="team" defaultChecked /> Internal – Core research team can view and edit; coordinators manage</label><br />
            <label><input type="radio" name="_sharing" value="restricted" /> Restricted – only me until I grant access to named people or groups</label>
          </fieldset>
        )}
        {extra}
      </div>
      <div className="actions"><button type="submit">{isCreate ? `Create ${spec.label.toLowerCase()}` : "Save changes"}</button></div>
    </form>
  );
}

function defaultFor(f: Field, opts: Record<string, Opt[]>): unknown {
  if (f.kind === "issue" && opts.__preselectIssue) return opts.__preselectIssue[0]?.id;
  return null;
}

/** Generic "link to …" form. `a` is the current record; user picks `b`. */
export function LinkForm({ kind, a, options, returnTo, label, extras }: {
  kind: string; a: string; options: Opt[]; returnTo: string; label: string; extras?: { name: string; label: string; options?: [string, string][] }[];
}) {
  const spec = LINKS[kind];
  return (
    <details className="no-print">
      <summary>{label}</summary>
      <form action={addLink} className="filters" style={{ marginTop: 6 }}>
        <input type="hidden" name="_kind" value={kind} />
        <input type="hidden" name="a" value={a} />
        <input type="hidden" name="_return" value={returnTo} />
        <label>Record<select name="b" required defaultValue=""><option value="" disabled>Select…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        {(extras ?? []).filter((e) => spec.extra?.includes(e.name)).map((e) => (
          <label key={e.name}>{e.label}
            {e.options ? <select name={e.name}>{e.options.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select> : <input name={e.name} />}
          </label>
        ))}
        <button type="submit">Add link</button>
      </form>
    </details>
  );
}

export function Unlink({ kind, id, returnTo }: { kind: string; id: string; returnTo: string }) {
  return (
    <form action={removeLink} style={{ display: "inline" }} className="no-print">
      <input type="hidden" name="_kind" value={kind} />
      <input type="hidden" name="_id" value={id} />
      <input type="hidden" name="_return" value={returnTo} />
      <button className="danger" type="submit" title="Remove this link (audited)">unlink</button>
    </form>
  );
}

export function RecordPanel({ meta, v, returnTo }: { meta: Record<string, unknown> | null; v: VocabMap; returnTo: string }) {
  if (!meta) return null;
  const level = Number(meta.my_level);
  return (
    <aside className="card small" aria-label="Record controls">
      <h3>Record controls</h3>
      <dl className="kv">
        <dt>Access</dt><dd><Access level={String(meta.access_level)} /></dd>
        <dt>Your permission</dt><dd>{["none", "read", "edit", "manage"][level]}</dd>
        <dt>Review status</dt><dd>{v.get("review_status")?.find((t) => t.code === meta.review_status)?.label}</dd>
        <dt>Publication</dt><dd>{v.get("publication_state")?.find((t) => t.code === meta.publication_state)?.label}</dd>
        <dt>Derived publication</dt><dd>{String(meta.derived_publication_permission).replace("_", " ")}</dd>
        <dt>Provenance</dt><dd>{meta.source_sheet ? `${meta.source_sheet}${meta.source_row ? `, row ${meta.source_row}` : ""}` : `Created ${fmtDate(meta.created_at as string)}`}</dd>
        <dt>Updated</dt><dd>{fmtDate(meta.updated_at as string)}{meta.locally_modified ? " (edited since import)" : ""}</dd>
        {meta.contains_personal_data ? <><dt>Personal data</dt><dd><span className="badge warn">contains personal data – never public</span></dd></> : null}
      </dl>
      {level >= 2 && (
        <form action={setReviewStatus} className="filters" style={{ marginTop: 8 }}>
          <input type="hidden" name="_id" value={String(meta.id)} />
          <input type="hidden" name="_return" value={returnTo} />
          <label>Review status
            <select name="review_status" defaultValue={String(meta.review_status)}>
              {(v.get("review_status") ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
            </select>
          </label>
          <button type="submit" className="secondary">Update</button>
        </form>
      )}
      <p className="small">
        <Link href={`/records/${meta.id}/history`}>History ({String(meta.revision_count)})</Link>
        {level >= 3 && <> · <Link href={`/records/${meta.id}/sharing`}>Sharing &amp; disclosure</Link></>}
      </p>
    </aside>
  );
}
