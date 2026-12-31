import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { addEntry, type Count, getEntries, removeEntry, saveCount } from "./db.ts";
import { checkDigitFits, cleanCode, type Entry, MAX_QUANTITY, productCount, ScanGate, totals } from "./logic.ts";
import { allowSound, signal, startScanner } from "./scanner.ts";

export default function CountScreen({ count }: { count: Count }) {
  const [entries, setEntries] = useState<Entry[]>();
  const [current, setCurrent] = useState("");
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const names = useMemo(() => new Map(count.products.map((p) => [p.barcode, p.name])), [count]);
  const sums = useMemo(() => totals(entries ?? []), [entries]);

  useEffect(() => { getEntries(count.id).then(setEntries, (e: Error) => setError(e.message)); }, [count.id]);

  async function add(barcode: string, change: number) {
    setError("");
    try {
      const entry: Entry = { countId: count.id, barcode, change, at: Date.now() };
      const id = await addEntry(entry); // shown only once it is safely stored
      setEntries((all) => [...(all ?? []), { ...entry, id }]);
      setCurrent(barcode);
      return true;
    } catch (e) { signal(false); setError((e as Error).message); return false; }
  }
  const latest = useRef(add);
  latest.current = add;

  useEffect(() => {
    if (!camera || !video.current) return;
    const gate = new ScanGate();
    let stop: (() => void) | undefined, left = false;
    const quit = (message: string) => { if (!left) { setError(message); setCamera(false); } };
    startScanner(video.current, (text) => {
      const code = cleanCode(text);
      if (gate.accept(code, Date.now())) void latest.current(code, 1).then((saved) => { if (saved) signal(names.has(code)); });
    }, quit).then((s) => { if (left) s(); else stop = s; }, (e: Error) => quit(e.message));
    return () => { left = true; stop?.(); };
  }, [camera, names]);

  async function type(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, code = cleanCode(String(new FormData(form).get("code")));
    if (!code) return;
    if (!names.has(code) && !checkDigitFits(code)) { setError(`${code} is not a complete barcode. Check the digits.`); return; }
    if (await add(code, 1)) form.reset();
  }
  async function setTotal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wanted = Number(new FormData(event.currentTarget).get("total"));
    if (Number.isInteger(wanted) && wanted >= 0 && wanted <= MAX_QUANTITY) await add(current, wanted - (sums.get(current) ?? 0));
  }
  async function undo() {
    const last = entries?.at(-1);
    if (!last?.id) return;
    try {
      await removeEntry(last.id);
      setEntries((all) => all!.slice(0, -1));
      setCurrent(entries!.at(-2)?.barcode ?? "");
    } catch (e) { setError((e as Error).message); }
  }
  async function finish() {
    const left = count.products.filter((p) => !sums.has(p.barcode)).length;
    if (!confirm(left ? `${productCount(left)} not counted yet. Finish anyway?` : "Finish this count?")) return;
    try { await saveCount({ ...count, finished: Date.now() }); location.hash = `#/results/${count.id}`; }
    catch (e) { setError((e as Error).message); }
  }

  if (!entries) return error ? <p className="bad" role="alert">{error}</p> : <p>Opening…</p>;
  const total = sums.get(current) ?? 0, done = count.products.filter((p) => sums.has(p.barcode)).length;
  const recent = [...new Set(entries.map((e) => e.barcode).reverse())].filter((b) => b !== current).slice(0, 6);
  return (
    <div className="count">
      <div className="title"><h1>{count.name}</h1><p>{done} of {count.products.length} products counted</p></div>
      <div className={camera ? "camera on" : "camera"}>
        {camera ? <><video ref={video} playsInline muted aria-label="Camera view" /><i /><button onClick={() => setCamera(false)}>Stop camera</button></>
          : <button className="main" onClick={() => { allowSound(); setError(""); setCamera(true); }}>Scan with camera</button>}
      </div>
      <form className="type" onSubmit={type}>
        <label className="hidden" htmlFor="code">Barcode</label>
        <input id="code" name="code" required maxLength={60} autoComplete="off" inputMode="numeric" placeholder="Or type a barcode" /><button>Add</button>
      </form>
      {error && <p className="bad" role="alert">{error}</p>}
      {current && (
        <section className="item" aria-label="Last item">
          <div aria-live="polite"><h2>{names.get(current) ?? "Not in the product list"}</h2><p>{current}</p><strong className="total">{total}<span className="hidden"> counted</span></strong></div>
          <div className="buttons"><button onClick={() => void add(current, -1)} disabled={total <= 0} aria-label="Take one off">−1</button>
            <button onClick={() => void add(current, 1)} aria-label="Add one">+1</button>
            <form key={`${current}-${total}`} onSubmit={setTotal}><label>Set total<input name="total" type="number" inputMode="numeric" min={0} max={MAX_QUANTITY} step={1} required /></label><button>Set</button></form></div>
        </section>
      )}
      {recent.length > 0 && <ul className="list recent" aria-label="Counted before">{recent.map((b) => (
        <li key={b}><button onClick={() => setCurrent(b)}><strong>{names.get(b) ?? `Not in list: ${b}`}</strong><span>{sums.get(b)}</span></button></li>))}</ul>}
      <div className="buttons end"><button onClick={undo} disabled={!entries.length}>Undo last</button><a className="button" href={`#/results/${count.id}`}>See results</a>
        <button className="main" onClick={finish} disabled={!entries.length}>Finish count</button></div>
    </div>
  );
}
