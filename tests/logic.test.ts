import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkDigitFits, cleanCode, compare, parseCsv, readProducts, report, ScanGate, toCsv, totals, type Entry, type Product } from "../src/logic.ts";

const entry = (barcode: string, change: number): Entry => ({ countId: 1, barcode, change, at: 0 });
const product = (barcode: string, expected: number, cost: number | null = 1000): Product => ({ barcode, name: "Item " + barcode, expected, cost });

test("CSV: quotes, separators, line endings and empty lines", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n,\r\n"two\nlines",3'), [["a", "b"], ['x, "y"', "2"], ["two\nlines", "3"]]);
  assert.deepEqual(parseCsv("a;b\n1,5;2"), [["a", "b"], ["1,5", "2"]]);
});

test("check digits", () => {
  for (const good of ["5901234123457", "96385074", "036000291452", "ABC-1"]) assert.ok(checkDigitFits(good), good);
  for (const bad of ["5901234123458", "96385075", "036000291453"]) assert.ok(!checkDigitFits(bad), bad);
});

test("UPC codes match with or without the extra zero", () => {
  assert.equal(cleanCode("0036000291452"), "036000291452");
  assert.equal(cleanCode(" abc 1 "), "ABC1");
  assert.equal(cleanCode("5901234123457"), "5901234123457");
});

test("product list: good rows are kept and bad rows are explained", () => {
  const { products, problems } = readProducts([
    "Bar code,Product,Qty,Unit cost", "0036000291452,Sugar,\"1,200\",K32.50", "6.00123E+12,Oil,5,10", ",No code,5,10", "111,Half,1.5,10",
    "222,Minus,-1,10", "333,Dear,1,ten", "036000291452,Sugar again,3,10", "444,No cost,0,"].join("\n"));
  assert.deepEqual(products, [{ barcode: "036000291452", name: "Sugar", expected: 1200, cost: 3250 }, { barcode: "444", name: "No cost", expected: 0, cost: null }]);
  assert.deepEqual(problems.map((p) => p.slice(0, 5)), ["Row 3", "Row 4", "Row 5", "Row 6", "Row 7", "Row 8"]);
  assert.match(problems[0]!, /Excel/);
});

test("product list: unusable files give a clear message", () => {
  assert.throws(() => readProducts("a,b\n1,2"), /headings/);
  assert.throws(() => readProducts(""), /headings/);
  assert.throws(() => readProducts("Barcode,Name,Expected\n"), /no products/);
});

test("comparison: every state, and not counted differs from zero", () => {
  const rows = compare([product("A", 5), product("B", 5), product("C", 5), product("D", 5), product("E", 5, null)],
    [entry("A", 3), entry("B", 6), entry("C", 2), entry("C", 3), entry("E", 0), entry("Z", 2), entry("Y", 1), entry("Y", -1)]);
  assert.deepEqual(rows.map((r) => [r.barcode, r.state, r.counted, r.difference, r.value]), [
    ["A", "short", 3, -2, -2000], ["B", "over", 6, 1, 1000], ["C", "match", 5, 0, 0], ["D", "uncounted", null, 0, 0], ["E", "short", 0, -5, null],
    ["Z", "unlisted", 2, 2, null]]);
  assert.equal(totals([entry("A", 1), entry("A", 4)]).get("A"), 5);
});

test("holding an item in view counts once, showing it again counts again", () => {
  const gate = new ScanGate(1000);
  assert.deepEqual([0, 200, 900, 1800, 2700].map((t) => gate.accept("A", t)), [true, false, false, false, false]);
  assert.ok(gate.accept("B", 2750));
  assert.ok(gate.accept("A", 3700));
});

test("export: quoting, formulas and blanks", () => {
  assert.equal(toCsv([["=1+1", -3, null, 'a "b", c']]), "\uFEFF'=1+1,-3,,\"a \"\"b\"\", c\"\r\n");
  const text = report(compare([product("A", 5), product("B", 1)], [entry("A", 3)]));
  assert.match(text, /A,Item A,5,3,-2,-20,Short\r\n/);
  assert.match(text, /B,Item B,1,,,,Not counted\r\n/);
});

test("the sample list is clean and its barcodes are valid", () => {
  const { products, problems } = readProducts(readFileSync(new URL("../public/sample-products.csv", import.meta.url), "utf8"));
  assert.equal(products.length, 12);
  assert.deepEqual(problems, []);
  assert.ok(products.every((p) => checkDigitFits(p.barcode)));
});
