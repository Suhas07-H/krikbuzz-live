// build-worker.mjs injects the version and exact list of bundled assets.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(assets))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("krikbuzz-") && key !== version)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !assets.includes(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      const cached = await cache.match(url.pathname);
      if (url.pathname !== "/" && cached) return cached;
      try {
        return await fetch(event.request);
      } catch {
        return cached || Response.error();
      }
    })(),
  );
});
self.addEventListener("push", (event) => {
  const info = event.data?.json();
  if (!info?.title) return;
  event.waitUntil(
    self.registration.showNotification(info.title, {
      body: info.body,
      icon: "/icon-192.png",
      tag: "wicket-" + info.seq,
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const page = windows.find(
        (client) => new URL(client.url).pathname === "/",
      );
      if (page) return page.focus();
      return self.clients.openWindow("/");
    })(),
  );
});
