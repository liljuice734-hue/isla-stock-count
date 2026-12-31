import { type ChangeEvent, type FormEvent, useState } from "react";
import { addCount, type Count, saveProducts } from "./db.ts";
import { type Product, productCount, readProducts } from "./logic.ts";

const showDate = (time: number) => new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function Home({ products, counts, refresh }: { products: Product[]; counts: Count[]; refresh: () => Promise<void> }) {
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function use(text: string) {
    setError("");
    setMessage("");
    setProblems([]);
    try {
      const read = readProducts(text);
      if (products.length && !confirm(`Replace the current list of ${productCount(products.length)}? Counts you have already started keep their own list.`)) return;
      await saveProducts(read.products);
      void navigator.storage?.persist?.();
      setProblems(read.problems);
      setMessage(`${productCount(read.products.length)} loaded.`);
      await refresh();
    } catch (e) { setError((e as Error).message); }
  }
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5_000_000) setError("The file is larger than 5 MB.");
    else if (!/\.csv$/i.test(file.name)) setError("Choose a CSV file. In Excel, use Save As and pick CSV.");
    else await use(await file.text());
  }
  async function sample() {
    try {
      const reply = await fetch("./sample-products.csv");
      if (!reply.ok) throw new Error();
      await use(await reply.text());
    } catch { setError("The sample list could not be opened."); }
  }
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    try { location.hash = `#/count/${await addCount({ name, started: Date.now(), finished: null, products })}`; }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <h1>{products.length ? "Start a stock count" : "Count stock with your phone"}</h1>
      {!products.length && <p className="lead">Load your product list, scan the shelves, and see what is short or over. Everything stays on this device.</p>}
      {products.length > 0 && (
        <form className="start" onSubmit={start}>
          <label>Name of this count<input name="name" required maxLength={60} placeholder="Main shop, front shelves" /></label>
          <button className="main">Start counting</button>
        </form>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <p role="status" className={message ? "good" : "hidden"}>{message}</p>
      {problems.length > 0 && (
        <details className="bad" open><summary>{problems.length} {problems.length === 1 ? "row was" : "rows were"} left out</summary>
          <ul>{problems.slice(0, 50).map((p) => <li key={p}>{p}</li>)}</ul></details>
      )}
      {counts.length > 0 && (
        <section><h2>Your counts</h2>
          <ul className="list">{[...counts].reverse().map((c) => (
            <li key={c.id}><a href={`#/${c.finished ? "results" : "count"}/${c.id}`}><strong>{c.name}</strong>
              <span>{c.finished ? `Finished ${showDate(c.finished)}` : `In progress since ${showDate(c.started)}`}</span></a></li>))}</ul>
        </section>
      )}
      <section><h2>Product list</h2>
        <p>{products.length ? `${productCount(products.length)} on this device.` : "A CSV file with the headings Barcode, Name and Expected. Cost is optional."}</p>
        <div className="buttons">
          <label className="button">{products.length ? "Load another list" : "Load product list"}<input type="file" accept=".csv,text/csv" onChange={pick} /></label>
          <button onClick={sample}>Use the sample list</button>
        </div>
      </section>
      <footer>Demo by IslaTech. The sample products are invented. <a href="./licences.txt">Open-source licences</a></footer>
    </>
  );
}
