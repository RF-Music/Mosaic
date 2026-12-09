/* Mosaic's service worker. It does three things:
   - opens the app even when the phone's offline (the last copy of the page it saw), while always fetching the newest page when
     online, so every push to main shows up straight away
   - keeps the icons handy
   - shows phone notifications (sent by the Supabase function "push"), and opens the right part of the app when one's tapped */
const V = "mosaic-v1";
const SHELL = ["/", "/manifest.json", "/icons/icon-192.png", "/icons/badge-96.png", "/icons/favicon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (r.mode === "navigate") {
    e.respondWith(
      fetch(r).then((res) => {
        if (res.ok && u.pathname === "/") { const c = res.clone(); caches.open(V).then((x) => x.put("/", c)); }
        return res;
      }).catch(() => caches.match("/").then((m) => m || Response.error()))
    );
    return;
  }
  if (u.pathname.startsWith("/icons/") || u.pathname === "/manifest.json") {
    e.respondWith(caches.match(r).then((m) => m || fetch(r)));
  }
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  const o = { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", data: { url: d.url || "/?open=notes" } };
  if (d.tag) { o.tag = d.tag; o.renotify = true; }
  const jobs = [self.registration.showNotification(d.title || "Mosaic", o)];
  // the number on the app's icon: what's unread
  if (typeof d.n === "number" && self.navigator.setAppBadge) jobs.push((d.n > 0 ? self.navigator.setAppBadge(d.n) : self.navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
      const c = cs.find((x) => new URL(x.url).origin === location.origin);
      if (c) { c.postMessage({ mosaic: "open", url }); return c.focus(); }
      return self.clients.openWindow(url);
    })
  );
});
