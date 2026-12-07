import Link from "next/link";
import { LEGAL_STATUS, PARTY, lbl } from "@/lib/acts";
import { fmtDate } from "@/components/ui";

export type DeadlineRow = {
  id: string; article: string; obligation: string; obligated_party: string; deadline_date: string | null; previous_date: string | null;
  recurrence: string | null; legal_status: string; note: string | null; instrument_code?: string;
};

/** Regulatory deadlines in date order, undated ones last. Past dates are marked; a changed date shows the previous one. */
export function DeadlinesTable({ rows, showInstrument = false }: { rows: DeadlineRow[]; showInstrument?: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const iso = (d: string | Date) => new Date(d).toISOString().slice(0, 10);
  return (
    <div className="table-wrap"><table className="deadlines">
      <thead><tr><th>Date</th><th>Article</th><th>Who must act</th><th>Obligation</th><th>Previous date</th><th>Legal status</th></tr></thead>
      <tbody>{rows.map((d) => {
        const past = d.deadline_date ? iso(d.deadline_date) < today : false;
        const changed = d.previous_date && (!d.deadline_date || iso(d.previous_date) !== iso(d.deadline_date));
        return (
          <tr key={d.id} className={past ? "past" : undefined}>
            <td>{d.deadline_date ? <strong>{fmtDate(d.deadline_date)}</strong> : <span className="unknown">no date specified</span>}{past && <div className="small muted">past</div>}{d.recurrence && <div className="small muted">{d.recurrence}</div>}</td>
            <td className="small">{d.article}{showInstrument && d.instrument_code && <div><Link href={`/acts/${d.instrument_code}`}>{d.instrument_code}</Link></div>}</td>
            <td className="small">{lbl(PARTY, d.obligated_party)}</td>
            <td className="small">{d.obligation}{d.note && <div className="muted">{d.note}</div>}</td>
            <td className="small">{d.previous_date ? (changed ? <span className="badge">was {fmtDate(d.previous_date)}</span> : "unchanged") : <span className="unknown">—</span>}</td>
            <td className="small">{lbl(LEGAL_STATUS, d.legal_status)}</td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );
}
