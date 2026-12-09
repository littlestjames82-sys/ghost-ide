// {{name}} service worker: cache-first for the
// app shell. Bump CACHE when the shell changes.
const CACHE = "{{name}}-v1";
const SHELL = ["./", "./index.html", "./style.css",
  "./manifest.json"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL)));
});
self.addEventListener("fetch", (e) => {
  e.respondWith(caches.match(e.request)
    .then((hit) => hit || fetch(e.request)));
});
