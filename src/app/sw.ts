/// <reference lib="esnext" />
/// <reference lib="webworker" />
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkOnly } from "serwist";
import { isCacheableAsset, isOfflineFallbackPage } from "@/lib/pwa/cache-rules";

// Serwist reemplaza `self.__SW_MANIFEST` con la lista de archivos estáticos a precargar.
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [
    {
      // Páginas del pasajero: siempre a la red y SIN guardar nada. Solo existe para que, si la red
      // falla, Serwist responda con la página de respaldo `/~offline` (los respaldos solo se aplican
      // a peticiones que atiende alguna regla).
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        isOfflineFallbackPage({ pathname: url.pathname, destination: request.destination }),
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ url, sameOrigin }) =>
        isCacheableAsset({ pathname: url.pathname, search: url.search, sameOrigin }),
      handler: new CacheFirst({
        cacheName: "static-assets",
        plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher: ({ request }) =>
          isOfflineFallbackPage({
            pathname: new URL(request.url).pathname,
            destination: request.destination,
          }),
      },
    ],
  },
});

serwist.addEventListeners();
