// Runs the built app in a separate, temporary Edge or Chrome profile: npm run build, then npm run test:browser
// The camera is a video file made here. The server is switched off before scanning, to prove that the app works offline.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const PORT = 8041, URL_ = `http://127.0.0.1:${PORT}/`, work = mkdtempSync(join(tmpdir(), "isla-stock-count-"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const timer = setTimeout(() => { console.error("Took longer than 90 seconds"); browser?.kill(); process.exit(1); }, 90_000);

// --- a camera film: item 1 for 2 s, nothing for 2 s, item 2 for 2 s, then again from the start
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const inverse = (s) => [...s].map((c) => (c === "1" ? "0" : "1")).join("");
function bars(code) {
  const d = [...code].map(Number), left = d.slice(1, 7).map((n, i) => (parity[d[0]][i] === "L" ? L[n] : [...inverse(L[n])].reverse().join("")));
  return "101" + left.join("") + "01010" + d.slice(7).map((n) => inverse(L[n])).join("") + "101";
}
function frame(code) {
  const w = 640, h = 360, y = Buffer.alloc(w * h, 150), bits = code && bars(code);
  if (bits) for (let r = 60; r < 300; r++) for (let c = 130; c < 510; c++) {
    const x = Math.floor((c - 177) / 3);
    y[r * w + c] = r > 90 && r < 270 && c >= 177 && bits[x] === "1" ? 30 : 225;
  }
  return Buffer.concat([Buffer.from("FRAME\n"), y, Buffer.alloc((w * h) / 2, 128)]);
}
const ONE = "2000000010014", TWO = "2000000010021", film = join(work, "camera.y4m");
writeFileSync(film, Buffer.concat([Buffer.from("YUV4MPEG2 W640 H360 F5:1 Ip A1:1 C420\n"), ...[ONE, "", TWO].flatMap((c) => Array(10).fill(frame(c)))]));

// --- a small server for the built files
const types = { ".txt": "text/plain; charset=utf-8", ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2", ".csv": "text/csv", ".webmanifest": "application/manifest+json" };
let newer = false;
const serve = () => new Promise((ready) => {
  const server = createServer((request, response) => {
    const name = normalize(new URL(request.url, URL_).pathname).replace(/^[\\/]+/, "") || "index.html", file = join("dist", name);
    if (name.includes("..") || !existsSync(file)) return response.writeHead(404).end();
    let body = readFileSync(file);
    if (newer && name === "sw.js") body = Buffer.from(String(body).replace(/isla-stock-count-[0-9a-f]{12}/, "isla-stock-count-newerversion"));
    response.writeHead(200, { "Content-Type": types[extname(name)] ?? "application/octet-stream" }).end(body);
  }).listen(PORT, "127.0.0.1", () => ready(server));
});
const off = (server) => new Promise((r) => { server.close(r); server.closeAllConnections(); });

// --- the browser
const program = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
assert.ok(program, "Edge or Chrome is needed");
let server = await serve();
const profile = join(work, "profile");
const browser = spawn(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-sync", "--disable-extensions", "--disable-gpu",
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${film}`, "--window-size=390,844", "about:blank"], { stdio: "ignore" });
const portFile = join(profile, "DevToolsActivePort");
while (!existsSync(portFile) || !readFileSync(portFile, "utf8").includes("\n")) await wait(100);
const debug = readFileSync(portFile, "utf8").split("\n")[0].trim();
const page = (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((t) => t.type === "page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (socket.onopen = r));
let next = 0;
const waiting = new Map(), errors = [];
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
  if (m.method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: true });
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { waiting.set(++next, r); socket.send(JSON.stringify({ id: next, method, params })); });
async function run(code) {
  const { result } = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "page error");
  return result?.result?.value;
}
async function until(what, code, seconds = 15) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(150)) { const value = await run(`return !!(${code})`).catch(() => null); if (value) return value; }
  throw new Error(`Did not happen: ${what}. The page shows: ${await run("return document.body.innerText").catch(() => "nothing")}`);
}
const click = (text) => run(`const b=[...document.querySelectorAll("button,a")].find(b=>b.textContent.trim()===${JSON.stringify(text)}); if(!b) throw new Error("No button: "+${JSON.stringify(text)}); b.click();`);
const step = (text) => console.log("ok  " + text);

let failed = false;
try {
  await Promise.all(["Page.enable", "Runtime.enable"].map((m) => send(m)));
  await send("Page.navigate", { url: URL_ });
  await until("the app is saved for offline use", `document.querySelector(".ready")`);
  step("the first visit saves the app on the device");

  await off(server);
  await assert.rejects(fetch(URL_));
  await send("Page.reload", { ignoreCache: false });
  await until("the app opens offline", `document.querySelector("h1") && performance.now() < 14000`);
  await click("Open-source licences");
  await until("the licences open offline", `document.body.innerText.includes("zxing-wasm")`);
  await send("Page.navigate", { url: URL_ });
  await until("the app opens again", `document.querySelector("h1")`);
  await click("Use the sample list");
  await until("the list loads offline", `document.body.innerText.includes("12 products on this device")`);
  await run(`document.querySelector("[name=name]").value="Offline test"`);
  await click("Start counting");
  await until("the count opens", `document.querySelector(".camera button")`);
  step("with the server off, the app opens, loads the list and starts a count");

  await click("Scan with camera");
  const began = Date.now();
  await until("both items are scanned", `["Mealie","Cooking"].every(n=>document.querySelector(".item,.recent") && document.body.innerText.includes(n))`, 25);
  await click("Stop camera");
  await wait(400);
  const shown = await run(`return [document.querySelector(".total").firstChild.textContent, ...[...document.querySelectorAll(".recent span")].map(s=>s.textContent)].map(Number)`);
  const most = Math.ceil((Date.now() - began) / 6000) + 1;
  assert.ok(shown.length === 2 && shown.every((n) => n >= 1 && n <= most), `counts ${shown}, at most ${most}`);
  step(`with the server off, the camera reads both barcodes and counts each showing once (${shown.join(" and ")})`);

  await run(`document.querySelector("[name=total]").value=7; document.querySelector(".item form").requestSubmit()`);
  await until("the total is set", `document.querySelector(".total").firstChild.textContent==="7"`);
  await run(`document.querySelector("#code").value="5901234123458"; document.querySelector(".type").requestSubmit()`);
  await until("a mistyped barcode is refused", `document.querySelector("[role=alert]")?.textContent.includes("not a complete barcode")`);
  await send("Page.reload");
  await until("the count is still there", `document.querySelector(".title p")?.textContent.startsWith("2 of 12")`);
  await click("Undo last");
  await until("undo works after a reload", `document.querySelector(".total") && document.querySelector(".total").firstChild.textContent!=="7"`);
  await click("Finish count");
  await until("the results open", `document.querySelectorAll(".rows li").length===12`);
  step("set total, bad barcode, reload, undo and finish all work offline");

  newer = true;
  server = await serve();
  await send("Page.reload");
  await until("the update is offered", `document.querySelector(".update button")`, 20);
  await click("Update now");
  await until("the new version is in use", `!document.querySelector(".update") && (await caches.keys()).join()==="isla-stock-count-newerversion"`, 20);
  await until("results survive the update", `document.querySelectorAll(".rows li").length===12`);
  step("an update is offered, installs when tapped, and keeps the count");
  assert.deepEqual(errors, []);
  step("no script errors");
} catch (error) {
  failed = true;
  console.error("FAILED  " + error.message, errors);
} finally {
  clearTimeout(timer);
  const closed = new Promise((r) => browser.once("exit", r));
  await Promise.race([send("Browser.close"), wait(2000)]);
  await Promise.race([closed, wait(4000)]);
  browser.kill();
  if (server.listening) await off(server);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { console.log(`Temporary files are left in ${work}`); }
}
process.exit(failed ? 1 : 0);
