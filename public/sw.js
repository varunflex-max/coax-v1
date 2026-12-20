/**
 * COAX V1 — service worker decommission stub.
 *
 * Offline-first functionality is explicitly out of scope for COAX V1
 * (COAX-V1-PRD.md §8). An earlier iteration of this
 * file cached authenticated /site/[slug]/admin* HTML in the browser's Cache
 * Storage, which persists PHI-bearing pages on shared devices.
 *
 * This stub keeps the same /sw.js URL so that any client which already
 * registered the old worker (skipWaiting + clients.claim made it take control
 * immediately) is replaced by this version, which unregisters itself and
 * deletes every cache the old worker created. Do not reintroduce caching of
 * authenticated responses here.
 */

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Remove every cache bucket the previous worker may have created.
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));

      // Unregister this worker everywhere so the browser stops controlling
      // pages with it. Network requests then go straight to the server and
      // private admin pages are never stored client-side.
      const registrations = await self.registration?.unregister?.();
      void registrations;

      const clientList = await self.clients.matchAll({ type: "window" });
      clientList.forEach((client) => {
        // Reload each controlled tab so it drops the old worker immediately.
        // Navigation can reject for hidden/discarded tabs; that is fine.
        client.navigate(client.url).catch(() => {});
      });
    })(),
  );
});

// No fetch handler: the worker must never intercept or store requests.
