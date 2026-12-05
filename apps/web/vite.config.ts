import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Gera dist/sw.js com a versão do build e a lista exata de arquivos dele (ver sw.js).
const serviceWorker: Plugin = {
  name: "service-worker",
  apply: "build",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle)
      .sort()
      .filter((f) => f.startsWith("assets/"));
    const template = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
    // Os nomes já têm hash do conteúdo: build igual gera versão igual e não dispara aviso de atualização à toa.
    const version = createHash("sha256")
      .update(template + files.join())
      .digest("hex")
      .slice(0, 12);
    const source = template
      .replace("__VERSION__", version)
      .replace("__PRECACHE__", JSON.stringify(["/index.html", ...files.map((f) => `/${f}`)]));
    this.emitFile({ type: "asset", fileName: "sw.js", source });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker],
  // API_PROXY: outra API local (ex.: duas sessões de desenvolvimento ao mesmo tempo).
  server: { proxy: { "/api": process.env.API_PROXY ?? "http://localhost:3000" } },
});
