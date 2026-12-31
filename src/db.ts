// Everything is kept in the browser's own database on this device.
import type { Entry, Product } from "./logic.ts";

export type Count = { id: number; name: string; started: number; finished: number | null; products: Product[] };

const opened = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("isla-stock-count", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("settings");
    request.result.createObjectStore("counts", { keyPath: "id", autoIncrement: true });
    request.result.createObjectStore("entries", { keyPath: "id", autoIncrement: true }).createIndex("countId", "countId");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error("This browser will not let the app save data. Turn off private browsing and try again."));
});
opened.catch(() => {}); // each action reports the problem itself

type Stores = "settings" | "counts" | "entries";

/** Resolves only when the whole change is safely stored. */
async function change<T>(stores: Stores[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
    const request = work(t);
    t.oncomplete = () => resolve(request?.result as T);
    t.onabort = t.onerror = () => reject(new Error(t.error?.name === "QuotaExceededError" ? "This device is full, so the change was not saved." : "The change could not be saved."));
  });
}

export const getProducts = () => change<Product[] | undefined>(["settings"], "readonly", (t) => t.objectStore("settings").get("products"));
export const saveProducts = (products: Product[]) => change(["settings"], "readwrite", (t) => t.objectStore("settings").put(products, "products"));
export const getCounts = () => change<Count[]>(["counts"], "readonly", (t) => t.objectStore("counts").getAll());
export const addCount = (count: Omit<Count, "id">) => change(["counts"], "readwrite", (t) => t.objectStore("counts").add(count)) as Promise<number>;
export const saveCount = (count: Count) => change(["counts"], "readwrite", (t) => t.objectStore("counts").put(count));
export const getEntries = (countId: number) => change<Entry[]>(["entries"], "readonly", (t) => t.objectStore("entries").index("countId").getAll(countId));
export const addEntry = (entry: Entry) => change(["entries"], "readwrite", (t) => t.objectStore("entries").add(entry)) as Promise<number>;
export const removeEntry = (id: number) => change(["entries"], "readwrite", (t) => t.objectStore("entries").delete(id));
export const removeCount = (id: number) => change(["counts", "entries"], "readwrite", (t) => {
  t.objectStore("counts").delete(id);
  const cursor = t.objectStore("entries").index("countId").openKeyCursor(id);
  cursor.onsuccess = () => { if (cursor.result) { t.objectStore("entries").delete(cursor.result.primaryKey); cursor.result.continue(); } };
});
