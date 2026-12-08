// Guarda la app en el dispositivo para que abra aunque falle la cobertura.
const CACHE = "bar-v2";
const SDK = "https://www.gstatic.com/firebasejs/12.18.0/firebase-";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html", "app.js", "styles.css", "firebase-config.js", "manifest.json", SDK + "app.js", SDK + "auth.js", SDK + "firestore.js"])));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || (url.origin !== location.origin && url.hostname !== "www.gstatic.com")) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); } return r; })
      .catch(() => caches.match(e.request))
  );
});
