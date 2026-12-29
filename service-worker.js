"use strict";

// Sudoku service worker.
//
// Caching strategy:
//   - App shell/runtime assets are NETWORK-FIRST: the worker always tries the
//     network so newly deployed versions are picked up through ordinary
//     browser use, falling back to cache when offline (offline play preserved
//     after one successful load).
//   - Precaching during install uses cache: "reload" requests so a new worker
//     never seeds its cache from stale HTTP-cache entries.
//   - Versioned cache name: activating a new worker deletes older caches.
//   - skipWaiting() + clients.claim() let a new worker activate promptly; the
//     already-open tab keeps running its already-loaded code, so an
//     in-progress game is never disrupted. The fresh version is served from
//     the next ordinary reload/navigation onward.

const CACHE_NAME = "sudoku-shell-v7";
const APP_SHELL = [
    "./",
    "./index.html",
    "./style.css",
    "./puzzle.js",
    "./app.js",
    "./manifest.json",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => Promise.all(
                APP_SHELL.map((url) => {
                    // cache: "reload" bypasses the browser HTTP cache so a
                    // newly installed worker never precaches a stale copy of
                    // the application shell.
                    const request = new Request(url, { cache: "reload" });
                    return fetch(request).then((response) => {
                        if (!response.ok) {
                            throw new Error(`precache fetch failed for ${url}: ${response.status}`);
                        }
                        return cache.put(url, response);
                    });
                })
            ))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((cacheNames) => Promise.all(
                cacheNames
                    .filter((cacheName) => cacheName !== CACHE_NAME)
                    .map((cacheName) => caches.delete(cacheName))
            ))
            .then(() => self.clients.claim())
    );
});

function isAppShellRequest(request) {
    const url = new URL(request.url);
    const scope = new URL(self.registration.scope);
    if (url.origin !== scope.origin) {
        return false;
    }
    // Treat same-origin GET requests for our own shell assets as revalidating.
    return url.pathname.startsWith(scope.pathname);
}

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") {
        return;
    }

    if (!isAppShellRequest(event.request)) {
        return;
    }

    // Network-first with cache fallback: ordinary reloads pick up newly
    // deployed code; when the network is unavailable the cached shell keeps
    // offline play working.
    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return response;
            })
            .catch(() => caches.match(event.request).then((cachedResponse) => {
                if (cachedResponse) {
                    return cachedResponse;
                }
                if (event.request.mode === "navigate") {
                    return caches.match("./index.html");
                }
                return Response.error();
            }))
    );
});
