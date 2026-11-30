import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { switchWorkspace, withUser } from "@/lib/db";
import { isPeriod, monthView, stageTerms, type Observation } from "@/lib/monthly";
import { correctObservation, saveObservation } from "@/server/monthly";
import { Flash, SourceList, Text, type SP } from "@/components/ui";

export default async function ReviewQuestion({ params, searchParams }: { params: Promise<{ period: string; code: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { period, code } = await params;
  const sp = await searchParams;
  if (!isPeriod(period) || !user.roles.some((r) => ["reviewer", "researcher", "coordinator"].includes(r))) notFound();
  const data = await withUser(user.id, async (db) => {
    const ws = (await db.query(`select workspace from app.sub_issues where code = $1 and taxonomy_version = app.active_taxonomy() and active`, [code])).rows[0]?.workspace;
    if (ws) await switchWorkspace(db, ws);
    const month = (await db.query(`select status from app.review_months where period = $1 and workspace = app.current_ws()`, [period])).rows[0];
    if (!month) return null;
    const v = await monthView(db, period);
    const row = v.rows.find((r) => r.code === code);
    if (!row) return null;
    const comps = (await db.query(`select a.code, a.title, a.success_criterion from app.sub_issue_lineage l join app.sub_issues a on a.id = l.legacy_sub_issue_id where l.active_sub_issue_id = $1 order by a.code`, [row.id])).rows;
    const users = (await db.query(`select id, display_name from app.users where status = 'active' order by display_name`)).rows;
    return { status: month.status as string, v, row, comps, users, t: await stageTerms(db) };
  });
  if (!data) notFound();
  const { row, v, t, comps } = data;
  const closed = data.status === "closed";
  const copy = sp.copy === "1" && row.prev ? row.prev : null; // prefill only — nothing is saved until the reviewer submits
  const base: Partial<Observation> = copy ?? row.obs ?? {};
  const prev = row.prev;
  const merged = comps.length > 1;
  const defaultVerdict = (c: string) => (row.obs?.component_verdicts?.[c] ?? copy?.component_verdicts?.[c] ?? "NA");
  return (
    <>
      <p className="small"><Link href={`/monthly/${period}`}>Review month {period}</Link> · <Link href={`/questions/${code}?month=${period}`}>question page</Link></p>
      <h1><span className="code">{row.code}</span> {row.title}</h1>
      <Flash sp={sp} />
      <dl className="kv">
        <dt>Success criterion</dt><dd><Text>{row.criterion}</Text></dd>
        {merged && <><dt>Components</dt><dd>{comps.map((c) => <div key={c.code} className="small"><strong>{c.code}</strong> {c.title}: {c.success_criterion}</div>)}</dd></>}
      </dl>

      <div className="card" style={{ background: "var(--bg-2)", margin: "10px 0" }}>
        <h3 style={{ marginTop: 0 }}>Reference — {v.prevPeriod}</h3>
        {prev ? (
          <dl className="kv small">
            <dt>Stage · setting</dt><dd>{prev.impl_code} · {t.stages.find((s) => s.code === prev.impl_code)?.label} · {prev.setting}</dd>
            <dt>Observed milestone</dt><dd>{prev.observed_milestone}</dd>
            <dt><strong>Next milestone to check</strong></dt><dd><strong>{prev.next_milestone}</strong></dd>
            <dt>Full-test verdict</dt><dd>{prev.full_test_code}</dd>
            <dt>Sources</dt><dd><SourceList text={prev.sources} /></dd>
          </dl>
        ) : <p className="unknown">No review on record for {v.prevPeriod}. This month will be a first observation.</p>}
        {prev && !closed && <p><Link className="btn secondary" href={`/monthly/${period}/${code}?copy=1`}>Copy {v.prevPeriod} into the form</Link> <span className="small muted">Copying does not mark the question reviewed.</span></p>}
      </div>

      <h2>{closed ? `Correction to closed month ${period}` : `Review ${period}`}</h2>
      <p className="lede">Did the last next milestone happen? What dated evidence shows it? What should we look for next month?</p>
      <form action={closed ? correctObservation : saveObservation} className="card">
        <input type="hidden" name="period" value={period} /><input type="hidden" name="code" value={code} />
        <fieldset className="field wide"><legend><strong>What did the review find?</strong></legend>
          <label><input type="radio" name="change_kind" value="no_new_evidence" defaultChecked={(base.change_kind ?? "") === "no_new_evidence"} /> No new evidence — I checked and nothing has changed</label><br />
          <label><input type="radio" name="change_kind" value="event" defaultChecked={base.change_kind === "event"} /> A new real-world event (decision, test result, withdrawal, new jurisdiction, narrower scope…)</label><br />
          <label><input type="radio" name="change_kind" value="editorial" defaultChecked={base.change_kind === "editorial"} /> Editorial reclassification (our assessment changes, not the world)</label>
        </fieldset>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <div className="field"><label htmlFor="impl">Implementation stage *</label>
            <select id="impl" name="impl_code" defaultValue={base.impl_code ?? ""} required>
              <option value="" disabled>Choose…</option>
              {t.stages.map((s) => <option key={s.code} value={s.code} title={s.definition ?? ""}>{s.code} · {s.label}</option>)}
            </select>
            <span className="help">Movement in either direction is allowed. X = not reviewed this month.</span>
          </div>
          <div className="field"><label htmlFor="setting">Evidence setting (where)</label><input id="setting" name="setting" defaultValue={base.setting ?? ""} /></div>
          <div className="field"><label htmlFor="ed">Event date (for a new event)</label><input id="ed" type="date" name="event_date" defaultValue={base.event_date ?? ""} /></div>
          <div className="field"><label htmlFor="rd">Review date</label><input id="rd" type="date" name="review_date" defaultValue={row.obs?.review_date ?? new Date().toISOString().slice(0, 10)} /></div>
          <div className="field wide"><label htmlFor="om">Observed milestone (what actually happened)</label><textarea id="om" name="observed_milestone" defaultValue={base.observed_milestone ?? ""} /></div>
          <div className="field wide"><label htmlFor="nm">Next observable milestone (what to check next month)</label><textarea id="nm" name="next_milestone" defaultValue={base.next_milestone ?? ""} /></div>
          {merged ? (
            <fieldset className="field wide"><legend>Full-test verdict per component (the lower supported verdict applies; an unassessed component gives NA)</legend>
              {comps.map((c) => (
                <label key={c.code} style={{ display: "block" }}>{c.code} {c.title}{" "}
                  <select name={`comp_${c.code}`} defaultValue={defaultVerdict(c.code)}>{t.verdicts.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</select>
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="field"><label htmlFor="ft">Full-test verdict (independent of the stage)</label>
              <select id="ft" name="full_test_code" defaultValue={base.full_test_code ?? "NA"}>{t.verdicts.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.label}</option>)}</select>
            </div>
          )}
          <div className="field"><label htmlFor="eb">Evidence basis</label><input id="eb" name="evidence_basis" defaultValue={base.evidence_basis ?? ""} /></div>
          <div className="field"><label htmlFor="rs">Regulatory status</label><input id="rs" name="regulatory_status_text" defaultValue={base.regulatory_status_text ?? ""} /></div>
          <div className="field wide"><label htmlFor="src">Sources (one per line; dated where possible)</label><textarea id="src" name="sources" defaultValue={base.sources ?? ""} /></div>
          <div className="field wide"><label htmlFor="mn">Movement note (date, source and what happened; why, for an editorial change)</label><textarea id="mn" name="movement_note" defaultValue={copy ? "" : (row.obs?.movement_note ?? "")} /></div>
          <div className="field"><label htmlFor="ow">Owner (optional)</label>
            <select id="ow" name="owner_user_id" defaultValue=""><option value="">—</option>{data.users.map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}</select></div>
          {closed ? (
            <div className="field wide"><label htmlFor="cr">Reason for the correction *</label><textarea id="cr" name="correction_reason" required /></div>
          ) : !row.obs && (
            <fieldset className="field"><legend>Access</legend>
              <label><input type="radio" name="_sharing" value="team" defaultChecked /> Research team</label><br />
              <label><input type="radio" name="_sharing" value="restricted" /> Restricted (only me until shared)</label>
            </fieldset>
          )}
        </div>
        <div className="actions"><button type="submit">{closed ? "Record correction" : "Save review"}</button></div>
      </form>
    </>
  );
}
