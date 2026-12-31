import "@fontsource-variable/figtree";
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import CountScreen from "./CountScreen.tsx";
import { type Count, getCounts, getProducts } from "./db.ts";
import Home from "./Home.tsx";
import type { Product } from "./logic.ts";
import Results from "./Results.tsx";
import "./styles.css";

const readRoute = () => { const [, page = "", id = ""] = location.hash.split("/"); return { page, id: Number(id) }; };

function useOffline() {
  const [ready, setReady] = useState(false);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const hadWorker = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("./sw.js").then((registration) => {
      const waiting = () => { if (registration.waiting && hadWorker) setUpdate(registration.waiting); };
      waiting();
      registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", waiting));
    }).catch(() => {});
    void navigator.serviceWorker.ready.then(() => setReady(true));
    const reload = () => { if (hadWorker) location.reload(); };
    navigator.serviceWorker.addEventListener("controllerchange", reload);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", reload);
  }, []);
  return { ready, update };
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [products, setProducts] = useState<Product[]>();
  const [counts, setCounts] = useState<Count[]>();
  const [error, setError] = useState("");
  const { ready, update } = useOffline();

  const refresh = useCallback(async () => {
    try {
      const [list, saved] = await Promise.all([getProducts(), getCounts()]);
      setProducts(list ?? []);
      setCounts(saved);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    void refresh();
    const change = () => { setRoute(readRoute()); void refresh(); scrollTo(0, 0); };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [refresh]);

  const count = counts?.find((c) => c.id === route.id);
  return (
    <>
      <header className="top">
        <a href="#/">Isla Stock Count</a>
        {ready && <span className="ready">Works offline</span>}
      </header>
      {update && <p className="update">A new version is ready. <button onClick={() => update.postMessage("update")}>Update now</button></p>}
      <main>
        {error ? <p className="bad" role="alert">{error}</p>
          : !products || !counts ? <p>Opening…</p>
          : count && route.page === "count" && !count.finished ? <CountScreen key={count.id} count={count} />
          : count ? <Results key={count.id} count={count} />
          : <Home products={products} counts={counts} refresh={refresh} />}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
