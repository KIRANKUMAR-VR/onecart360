/*
 * OneCart360 service worker: lets the installed app open without signal.
 * - App files (/_next/static, icons): served from the cache, fetched once.
 * - Pages: fetched fresh when online; the last copy is used offline.
 * - Data (Supabase) is not cached here: the app keeps its own offline copy.
 */
const STATIC_CACHE = "oc-static-v2"
const PAGE_CACHE = "oc-pages-v1"
const KEEP = [STATIC_CACHE, PAGE_CACHE]

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(PAGE_CACHE).then((c) => c.add(new Request("/offline.html", { cache: "reload" }))),
      // Pictures the app shows on every screen, so they appear offline too.
      caches.open(STATIC_CACHE).then((c) => c.addAll(["/logo.png", "/icon-192.png", "/icon-32.png", "/apple-icon.png"])),
    ]).catch(() => {}),
  )
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("oc-") && !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  /\.(?:png|jpg|jpeg|svg|ico|webp|woff2?)$/.test(url.pathname) ||
  url.pathname === "/manifest.webmanifest"

// Pages and their app-router data are stored per path, without query strings.
const pageKey = (url, rsc) => new Request(`${url.origin}${url.pathname}${rsc ? "?__oc_rsc=1" : ""}`)

// On a weak or missing connection a page request can hang for a long time before it
// fails. After this long, show the saved copy (if there is one) and let the request
// finish in the background to refresh it.
const SLOW_MS = 3000

async function networkFirst(request, key) {
  const network = fetch(request).then((response) => {
    if (response.ok && response.type === "basic" && !response.redirected) {
      const copy = response.clone()
      caches.open(PAGE_CACHE).then((c) => c.put(key, copy)).catch(() => {})
    }
    return response
  })
  network.catch(() => {})
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(async () => {
    const cached = await caches.match(key)
    if (!cached) return network
    return cached
  })
  try {
    return await Promise.race([network, slow])
  } catch (err) {
    const cached = await caches.match(key)
    if (cached) return cached
    throw err
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname === "/sw.js") return

  if (isStatic(url)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              caches.open(STATIC_CACHE).then((c) => c.put(request, copy)).catch(() => {})
            }
            return response
          }),
      ),
    )
    return
  }

  if (request.mode === "navigate") {
    event.respondWith(
      networkFirst(request, pageKey(url, false)).catch(async () => {
        return (
          (await caches.match(pageKey(new URL("/", url), false))) ||
          (await caches.match("/offline.html")) ||
          Response.error()
        )
      }),
    )
    return
  }

  // App-router data for in-app navigation. Prefetches are partial, so they are not stored.
  if (request.headers.get("RSC") === "1") {
    if (request.headers.get("Next-Router-Prefetch")) return
    event.respondWith(networkFirst(request, pageKey(url, true)).catch(() => Response.error()))
  }
})

// The app asks for its main pages to be stored while online, and clears them on log out.
self.addEventListener("message", (event) => {
  const data = event.data || {}
  if (data.type === "warm" && Array.isArray(data.paths)) {
    event.waitUntil(
      caches.open(PAGE_CACHE).then((cache) =>
        Promise.all(
          data.paths.map((path) =>
            fetch(path, { credentials: "same-origin" })
              .then((r) => (r.ok && !r.redirected ? cache.put(pageKey(new URL(path, self.location.origin), false), r) : null))
              .catch(() => null),
          ),
        ),
      ),
    )
  }
  if (data.type === "clear") {
    event.waitUntil(caches.delete(PAGE_CACHE))
  }
})

// Order alerts (web push). Only store-order events are sent by the server.
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : "" }
  }
  const title = data.title || "OneCart360"
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(url).catch(() => {})
          return client.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
