import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// OCR resources stay on the same origin and load only when requested.
function ocrAssets(): Plugin {
  const assets: Record<string, string> = {
    "worker.min.js": "tesseract.js/dist/worker.min.js",
    "tesseract-core-lstm.wasm.js": "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "eng.traineddata.gz": "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "fra.traineddata.gz": "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz",
  };
  let root = process.cwd();
  return {
    name: "network-studio-ocr-assets",
    configResolved(config) { root = config.root; },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url?.split("?")[0].replace(/^\/ocr\//, "") ?? "";
        if (!Object.hasOwn(assets, name)) return next();
        response.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : "application/gzip");
        response.end(readFileSync(resolve(root, "node_modules", assets[name])));
      });
    },
    generateBundle() {
      for (const [name, path] of Object.entries(assets)) this.emitFile({ type: "asset", fileName: `ocr/${name}`, source: readFileSync(resolve(root, "node_modules", path)) });
    },
  };
}
// Only files produced by this build and the explicit public app shell are cached.
function offlineShell(): Plugin {
  let root = process.cwd();
  return {
    name: "network-studio-offline-shell",
    apply: "build",
    enforce: "post",
    configResolved(config) { root = config.root; },
    generateBundle(_, bundle) {
      const files = Object.values(bundle).filter((file) => !file.fileName.endsWith(".map") && !file.fileName.startsWith("ocr/"));
      const hash = createHash("sha256");
      for (const file of files) {
        hash.update(file.fileName);
        hash.update(file.type === "chunk" ? file.code : file.source);
      }
      for (const path of ["index.html", "public/manifest.webmanifest", "public/icon-192.png", "public/icon-512.png"]) {
        hash.update(readFileSync(resolve(root, path)));
      }
      const paths = [...new Set(["index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", ...files.map((file) => file.fileName)])];
      const version = hash.digest("hex").slice(0, 16);
      const worker = `
const scope = self.registration.scope;
const prefix = "network-studio-shell:" + scope + ":";
const cacheName = prefix + "${version}";
const paths = ${JSON.stringify(paths)};
const urls = paths.map(path => new URL(path, scope).href);
const allowed = new Set(urls);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(urls.map(url => new Request(url, { cache: "reload", credentials: "same-origin" })))));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== new URL(scope).origin || url.search || url.hash) return;
  const key = request.mode === "navigate" && url.href === scope ? new URL("index.html", scope).href : request.mode === "navigate" && url.href === new URL("docs/", scope).href ? new URL("docs/index.html", scope).href : url.href;
  if (!allowed.has(key)) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await (await caches.open(cacheName)).match(key)) || Response.error()));
    return;
  }
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) || fetch(request)));
});
`;
      this.emitFile({ type: "asset", fileName: "sw.js", source: worker });
    },
  };
}

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: { studio: resolve("index.html"), docs: resolve("docs/index.html") } } },
  plugins: [react(), ocrAssets(), offlineShell()],
});
