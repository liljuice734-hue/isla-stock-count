import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Writes sw.js with the exact list of built files, so the first visit saves the whole app for offline use. */
const offline = (): Plugin => ({
  name: "offline",
  apply: "build",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const extra = readdirSync("public"), hash = createHash("sha256");
      for (const [name, item] of Object.entries(bundle)) hash.update(name).update(item.type === "chunk" ? item.code : item.source);
      for (const name of extra) hash.update(name).update(readFileSync("public/" + name));
      const worker = readFileSync("src/sw.js", "utf8");
      hash.update(worker);
      const files = ["./", ...Object.keys(bundle).filter((n) => n !== "index.html"), ...extra];
      this.emitFile({ type: "asset", fileName: "sw.js", source: worker.replace("__FILES__", JSON.stringify(files)).replace("__VERSION__", hash.digest("hex").slice(0, 12)) });
    },
  },
});

export default defineConfig({ base: "./", plugins: [react(), offline()] });
