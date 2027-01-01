// Keeps Jarvis opening instantly, even when the computer it came from is switched off.
// The AI, weather and voices still need the internet.
const CACHE = "jarvis-v15";
const SHELL = ["./", "index.html", "extras.js", "facts.js", "panels.js", "talk.js", "core.js", "vendor/neural-orb.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== "jarvis-keep").map((k) => caches.delete(k)))).then(() => self.clients.claim())));
let gone = 0; // when the computer last failed to answer in time: the next files come from the saved copy at once
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // The box for the kept setup (see openBox in index.html): always answered here, never by the website.
  if (e.request.url.startsWith(self.registration.scope + "kept/")) return e.respondWith(new Response("<!doctype html><title>box</title>", { headers: { "Content-Type": "text/html", "Cache-Control": "no-store" } }));
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  const saved = () => caches.match(e.request).then((r) => r ?? (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
  // A fresh copy when it comes quickly (so updates arrive), otherwise the saved one: a switched-off computer doesn't answer at all.
  const fresh = fetch(e.request).then(async (r) => { if (r.ok) { const copy = r.clone(); await (await caches.open(CACHE)).put(e.request, copy); } return r; });
  e.waitUntil(fresh.catch(() => {}));
  const late = new Promise((go) => setTimeout(() => { gone = Date.now(); go(); }, Date.now() - gone < 10_000 ? 0 : 1200));
  fresh.then(() => (gone = 0), () => {});
  e.respondWith(Promise.race([fresh.catch(() => null), late]).then(async (r) => (r?.ok ? r : (await saved()) ?? r ?? fresh)));
});
self.addEventListener("message", (e) => { if (e.data === "box?") e.ports[0]?.postMessage("box is private"); });
