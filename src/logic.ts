// Counting rules and file handling. No screen or storage code here, so all of it can be tested on its own.

export type Product = { barcode: string; name: string; expected: number; cost: number | null }; // cost in ngwee
export type Entry = { id?: number; countId: number; barcode: string; change: number; at: number };
export type State = "short" | "over" | "match" | "uncounted" | "unlisted";
export type Row = { barcode: string; name: string; expected: number; counted: number | null; difference: number; value: number | null; state: State };

export const MAX_QUANTITY = 1_000_000;
const MAX_PRODUCTS = 20_000;

/** A 12-digit UPC code is the same as a 13-digit code that starts with 0, and scanners may report either. */
export const cleanCode = (code: string): string => {
  const text = code.replace(/\s/g, "").toUpperCase();
  return /^0\d{12}$/.test(text) ? text.slice(1) : text;
};

/** The last digit of a shop barcode checks the others. Returns true for codes that have no such digit. */
export function checkDigitFits(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return true;
  const digits = [...code].map(Number), last = digits.pop()!;
  const sum = digits.reverse().reduce((total, d, i) => total + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === last;
}

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.slice(0, (clean + "\n").indexOf("\n"));
  const separator = [",", ";", "\t"].reduce((best, s) => (first.split(s).length > first.split(best).length ? s : best));
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n") { rows.push([...row, cell.replace(/\r$/, "")]); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

const HEADINGS: Record<string, string[]> = {
  barcode: ["barcode", "bar code", "code", "ean", "upc", "sku"],
  name: ["name", "product", "product name", "item", "description"],
  expected: ["expected", "stock", "quantity", "qty", "in stock", "expected quantity", "on hand"],
  cost: ["cost", "unit cost", "cost price"],
};

export function readProducts(text: string): { products: Product[]; problems: string[] } {
  const [headings, ...rows] = parseCsv(text);
  const names = (headings ?? []).map((h) => h.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim());
  const column = (field: string) => names.findIndex((n) => HEADINGS[field]!.includes(n));
  const at = { barcode: column("barcode"), name: column("name"), expected: column("expected"), cost: column("cost") };
  if (at.barcode < 0 || at.name < 0 || at.expected < 0) throw new Error("The file needs these headings: Barcode, Name, Expected. Cost is optional.");
  if (rows.length > MAX_PRODUCTS) throw new Error(`The file has more than ${MAX_PRODUCTS.toLocaleString("en")} products.`);
  const products: Product[] = [], problems: string[] = [], seen = new Set<string>();
  rows.forEach((row, index) => {
    const line = index + 2, code = cleanCode(row[at.barcode] ?? ""), name = row[at.name] ?? "";
    const expected = (row[at.expected] ?? "").replace(/,/g, ""), cost = at.cost < 0 ? "" : (row[at.cost] ?? "").replace(/^(ZMW|K)\s*/i, "").replace(/,/g, "");
    if (!code || !name) problems.push(`Row ${line}: the barcode or name is missing.`);
    else if (/^\d+([.,]\d+)?E\+?\d+$/.test(code)) problems.push(`Row ${line}: Excel shortened the barcode of ${name}. Format that column as Text or Number and save again.`);
    else if (!/^\d+$/.test(expected) || Number(expected) > MAX_QUANTITY) problems.push(`Row ${line}: the expected quantity of ${name} is not a whole number.`);
    else if (cost && !/^\d+(\.\d{1,2})?$/.test(cost)) problems.push(`Row ${line}: the cost of ${name} is not an amount.`);
    else if (seen.has(code)) problems.push(`Row ${line}: barcode ${code} is already in the list.`);
    else {
      seen.add(code);
      products.push({ barcode: code, name, expected: Number(expected), cost: cost ? Math.round(Number(cost) * 100) : null });
    }
  });
  if (!products.length) throw new Error(problems[0] ?? "The file has no products.");
  return { products, problems };
}

/** Adds up the entries. An item that was never counted is different from an item counted as zero. */
export function totals(entries: Entry[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const e of entries) sums.set(e.barcode, (sums.get(e.barcode) ?? 0) + e.change);
  return sums;
}

export function compare(products: Product[], entries: Entry[]): Row[] {
  const counted = totals(entries), listed = new Set(products.map((p) => p.barcode));
  const rows: Row[] = products.map((p) => {
    const found = counted.get(p.barcode) ?? null, difference = found === null ? 0 : found - p.expected;
    return {
      barcode: p.barcode, name: p.name, expected: p.expected, counted: found, difference,
      value: p.cost === null ? null : difference * p.cost,
      state: found === null ? "uncounted" : difference < 0 ? "short" : difference > 0 ? "over" : "match",
    };
  });
  for (const [barcode, quantity] of counted) {
    if (!listed.has(barcode) && quantity !== 0) rows.push({ barcode, name: "Not in the product list", expected: 0, counted: quantity, difference: quantity, value: null, state: "unlisted" });
  }
  return rows;
}

/** Holding a product in front of the camera must count it once. It counts again after it has been out of view. */
export class ScanGate {
  private seen = new Map<string, number>();
  private away: number;
  constructor(away = 1200) { this.away = away; }
  accept(code: string, now: number): boolean {
    const last = this.seen.get(code);
    this.seen.set(code, now);
    return last === undefined || now - last >= this.away;
  }
}

/** Text that starts like a formula gets a leading apostrophe, so a spreadsheet shows it instead of running it. */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (value: string | number | null) => {
    const text = value === null ? "" : typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? "'" + value : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export const stateName: Record<State, string> = { short: "Short", over: "Over", match: "Matches", uncounted: "Not counted", unlisted: "Not in list" };

export const report = (rows: Row[]) => toCsv([
  ["Barcode", "Name", "Expected", "Counted", "Difference", "Value of difference (ZMW)", "Result"],
  ...rows.map((r) => [r.barcode, r.name, r.expected, r.counted, r.counted === null ? null : r.difference, r.value === null || r.counted === null ? null : r.value / 100, stateName[r.state]]),
]);

export const money = (ngwee: number) => (ngwee < 0 ? "−K" : "K") + (Math.abs(ngwee) / 100).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const productCount = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "product" : "products"}`;
