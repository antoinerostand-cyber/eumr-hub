export function MonthPicker({ months, current, action }: { months: { period: string; status: string }[]; current: string; action: string }) {
  return (
    <form className="month-bar no-print" method="get" action={action}>
      <label className="small">Review month{" "}
        <select name="month" defaultValue={current}>
          {months.map((m) => <option key={m.period} value={m.period}>{m.period}{m.status === "draft" ? " (draft)" : ""}</option>)}
        </select>
      </label>
      <button type="submit" className="secondary">Show</button>
    </form>
  );
}
