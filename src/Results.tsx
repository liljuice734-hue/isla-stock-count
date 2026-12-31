import { useEffect, useMemo, useState } from "react";
import { type Count, getEntries, removeCount, saveCount } from "./db.ts";
import { compare, type Entry, money, report, type State, stateName } from "./logic.ts";

const order: State[] = ["short", "over", "unlisted", "uncounted", "match"];

export default function Results({ count }: { count: Count }) {
  const [entries, setEntries] = useState<Entry[]>();
  const [show, setShow] = useState<State | "all">("all");
  const [error, setError] = useState("");
  useEffect(() => { getEntries(count.id).then(setEntries, (e: Error) => setError(e.message)); }, [count.id]);
  const rows = useMemo(() => compare(count.products, entries ?? []).sort((a, b) =>
    order.indexOf(a.state) - order.indexOf(b.state) || Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0)), [count, entries]);
  if (!entries) return error ? <p className="bad" role="alert">{error}</p> : <p>Opening…</p>;

  const sum = (state: State) => rows.filter((r) => r.state === state).reduce((n, r) => n + (r.value ?? 0), 0);
  const lost = sum("short"), extra = sum("over"), noCost = rows.some((r) => r.value === null && (r.state === "short" || r.state === "over"));

  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([report(rows)], { type: "text/csv" }));
    link.download = `stock-count-${count.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || count.id}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  async function act(work: () => Promise<unknown>, next: string) {
    try { await work(); location.hash = next; } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="results">
      <div className="title"><h1>{count.name}</h1><p>{count.finished ? "Finished count" : "Still counting"}</p></div>
      <div className="sums"><p><span>Short</span><strong>{money(lost)}</strong></p><p><span>Over</span><strong>{money(extra)}</strong></p></div>
      {noCost && <p className="lead">Some products have no cost, so they are not in these amounts.</p>}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="filters" role="group" aria-label="Show">
        {(["all", ...order] as const).map((s) => {
          const n = s === "all" ? rows.length : rows.filter((r) => r.state === s).length;
          return n > 0 && <button key={s} aria-pressed={show === s} onClick={() => setShow(s)}>{s === "all" ? "All" : stateName[s]} {n}</button>;
        })}
      </div>
      <ul className="rows">{rows.filter((r) => show === "all" || r.state === show).map((r) => (
        <li key={r.barcode} className={r.state}>
          <div><strong>{r.name}</strong><small>{r.barcode}</small></div>
          <div>{r.counted === null ? <small>Expected {r.expected}</small> : <small>{r.counted} counted, {r.expected} expected</small>}
            <b>{r.counted === null ? "Not counted" : r.difference === 0 ? "Matches" : `${r.difference > 0 ? "+" : "−"}${Math.abs(r.difference)}`}</b></div>
        </li>))}</ul>
      <div className="buttons end">
        <button className="main" onClick={download}>Download results</button>
        {count.finished ? <button onClick={() => void act(() => saveCount({ ...count, finished: null }), `#/count/${count.id}`)}>Reopen count</button>
          : <a className="button" href={`#/count/${count.id}`}>Keep counting</a>}
        <button className="danger" onClick={() => confirm(`Delete "${count.name}" from this device? This cannot be undone.`) && void act(() => removeCount(count.id), "#/")}>Delete count</button>
      </div>
    </div>
  );
}
