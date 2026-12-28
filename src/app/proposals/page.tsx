import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { fieldLabel, myProposals, nextMeeting, targetHref } from "@/lib/changeProposals";
import { stageTerms } from "@/lib/monthly";
import { withdrawProposal } from "@/server/changeProposals";
import { Changed, DecisionBadge, FieldValue } from "@/components/proposals";
import { Empty, type SP } from "@/components/ui";

export default async function MyProposals({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { list, meeting, t } = await withUser(user.id, async (db) => ({ list: await myProposals(db), meeting: await nextMeeting(db), t: (await stageTerms(db)).stages }));
  return (
    <>
      <h1>My proposals</h1>
      <p className="lede">Changes you proposed, in both workspaces, and what the committee decided. To propose a change, open a question or an issue and choose “Propose a change”. <Link href="/help">How it works</Link>
        {meeting && <><br />Next meeting: <strong>{meeting.meeting}</strong>; proposals received by {meeting.deadline ?? meeting.meeting}.</>}</p>
      {sp.sent && <p className="flash ok" role="status">Proposal {String(sp.sent)} sent. Nothing changes until the committee decides; you will read its decision here.</p>}
      {sp.withdrawn && <p className="flash ok" role="status">Proposal withdrawn.</p>}
      {sp.error && <p className="flash err" role="alert">{String(sp.error)}</p>}
      {list.length ? list.map((p) => (
        <article key={p.id} className="card proposal-card" id={p.code}>
          <p style={{ margin: 0 }}><span className="code">{p.code}</span> · {p.targetId ? <Link href={targetHref(p.kind, p.targetCode)}>{p.targetCode}</Link> : p.targetCode} {p.targetTitle} · <strong>{fieldLabel(p.kind, p.field)}</strong> · <span className="small muted">sent {p.submitted}</span>{" "}
            {p.status === "pending" && <span className="badge warn">awaiting a decision</span>}{p.status === "withdrawn" && <span className="badge">withdrawn</span>}</p>
          <dl className="kv small" style={{ marginTop: 8 }}>
            <dt>Proposed</dt><dd><Changed field={p.field} before={p.base_value} after={p.proposed_value} t={t} /></dd>
            <dt>Why</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.rationale}</dd>
            {p.decisions.map((d) => <div key={d.id} style={{ display: "contents" }}>
              <dt>Decision {d.decided_at}</dt><dd><DecisionBadge d={d} /> <span style={{ whiteSpace: "pre-wrap" }}>{d.reason}</span>
                {(d.decision === "amended" || d.decision === "merged") && <div>Value retained: <FieldValue field={p.field} value={d.final_value} t={t} /></div>}</dd></div>)}
          </dl>
          {p.status === "pending" && <form action={withdrawProposal} style={{ marginTop: 8 }}><input type="hidden" name="id" value={p.id} /><button className="danger" type="submit">Withdraw</button></form>}
        </article>
      )) : <Empty>You have not proposed any change yet.</Empty>}
    </>
  );
}
