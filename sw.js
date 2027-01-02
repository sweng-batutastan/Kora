// Uygulama kabuğunu saklar, böylece internet yokken de açılır.
// Önce ağdan dener, olmazsa saklanan kopyayı kullanır. Sohbet istekleri saklanmaz.
const CACHE = "kora-site-v26";
const FILES = ["uygulama.html", "style.css", "app.js", "glass.js", "pick.js", "voice.js", "mic.js", "code.js", "run.html", "config.js", "katex.js", "katex.css", "figtree.woff2", "figtree-ext.woff2", "manifest.webmanifest", "icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kora-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.searchParams.has("code") || /\.(apk|mp4)$/.test(url.pathname)) return; // giriş kodu, APK ve video saklanmaz
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) || (e.request.mode === "navigate" ? caches.match("uygulama.html") : Response.error())),
  );
});
