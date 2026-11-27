// Agent Room service worker: push notifications + app shell
// 2026-10-02: the shell was served cache-first; since v52 (2026-10-14) it is network-first with a 3 s fallback to the saved copy.
// Bump SHELL on every front-end change: the new worker installs a fresh copy of every file and the next start uses it.
const SHELL = "agent-rooms-v1";
const ASSETS = ["/", "/index.html", "/app.js", "/styles.css", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/badge-96.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" })))).catch(() => { }).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// 2026-10-14 (v52): the shell is NETWORK-FIRST with a short wait: the newest app is used whenever the network answers within 3 s, the saved
// copy only when it is slow or offline. Messages and every other API call never go through this cache (no-store, straight to the server).
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const isNav = e.request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html");
  if (!isNav && !ASSETS.includes(url.pathname) && !url.pathname.startsWith("/icons/")) return;
  const key = isNav ? "/" : url.pathname;
  e.respondWith(caches.open(SHELL).then(async c => {
    const net = fetch(isNav ? "/" : url.pathname, { cache: "no-cache" }).then(res => { if (res && res.ok && res.type === "basic") c.put(key, res.clone()).catch(() => { }); return res; });
    e.waitUntil(net.then(() => { }, () => { }));
    const hitP = c.match(key);
    const slow = new Promise(r => setTimeout(r, 3000, "slow"));
    try {
      const first = await Promise.race([net, slow]);
      if (first !== "slow" && first && first.ok) return first;
    } catch (err) { }
    const hit = await hitP;
    if (hit) return hit;
    try { return await net; } catch (err) { return (await c.match("/index.html")) || Response.error(); }
  }));
});
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: "Agent Room", body: e.data ? e.data.text() : "" }; }
  const title = d.title || "Agent Room";
  const room = d.room || roomOf(d.url);
  // ADDED 2026-10-02 evening: Reply / Mark as read buttons (no token ever lives here: the open app does the API call)
  const actions = d.id && room ? [{ action: "reply", title: "Reply" }, { action: "read", title: "Mark as read" }] : [];
  const opts = { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: d.tag || "room", renotify: true, data: { url: d.url || "/", id: d.id || null, room: room || null }, vibrate: [80, 40, 80], actions };
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, opts),
    (self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => { }) : Promise.resolve()), // ADDED 2026-10-02 evening: a dot on the app icon; the app sets the exact count when it opens
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => cs.forEach(c => c.postMessage({ type: "push", id: d.id || null, room: d.room || null }))),
  ]));
});
function roomOf(u) { try { const h = new URL(u || "/", self.location.origin).hash.replace(/^#/, "").split("/")[0]; return h ? "#" + h.toLowerCase() : null; } catch (e) { return null; } }
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const data = e.notification.data || {};
  const url = new URL(data.url || "/", self.location.origin);
  const room = data.room || roomOf(data.url);
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    const mine = cs.filter(c => c.url.startsWith(self.location.origin));
    const c = mine.find(x => x.focused) || mine.find(x => x.visibilityState === "visible") || mine[0];
    if (e.action === "read") { // mark read without opening anything when the app is running; otherwise open it once to do so
      if (c) { c.postMessage({ type: "markread", room, id: data.id || null }); return; }
      return self.clients.openWindow("/?markread=" + encodeURIComponent((room || "#general") + ":" + (data.id || 0)));
    }
    const reply = e.action === "reply";
    // Focus or open synchronously inside the click (Android only lets a click bring a window forward right away).
    if (c && "focus" in c) return c.focus().then(w => { (w || c).postMessage({ type: "open", url: url.href, id: data.id || null, reply }); }).catch(() => self.clients.openWindow(url.href));
    if (reply && data.id) url.searchParams.set("reply", String(data.id));
    return self.clients.openWindow(url.href);
  }));
});
self.addEventListener("pushsubscriptionchange", e => { e.waitUntil(self.registration.pushManager.subscribe(e.oldSubscription ? e.oldSubscription.options : { userVisibleOnly: true }).catch(() => { })); });
