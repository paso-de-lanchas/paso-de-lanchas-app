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

const DEFAULT_NOTIFICATION_URL = "/pasajero/notificaciones";

function sanitizeInternalUrl(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_NOTIFICATION_URL;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return DEFAULT_NOTIFICATION_URL;
  }
  return trimmed;
}

self.addEventListener("push", (event) => {
  let title = "Paso de Lanchas";
  let body = "Tienes una nueva notificación.";
  let url = DEFAULT_NOTIFICATION_URL;
  let tag = "aviso";

  if (event.data) {
    try {
      const parsed = event.data.json() as {
        title?: unknown;
        body?: unknown;
        url?: unknown;
        tag?: unknown;
      };
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        title = parsed.title.trim();
      }
      if (typeof parsed.body === "string" && parsed.body.trim()) {
        body = parsed.body.trim();
      }
      url = sanitizeInternalUrl(parsed.url);
      if (typeof parsed.tag === "string" && parsed.tag.trim()) {
        tag = parsed.tag.trim();
      }
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText.trim()) {
        body = fallbackText.trim();
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | undefined;
  const targetUrl = sanitizeInternalUrl(data?.url);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        try {
          if (new URL(client.url).origin === self.location.origin && "focus" in client) {
            if ("navigate" in client) {
              await client.navigate(targetUrl).catch(() => {});
            }
            return client.focus();
          }
        } catch {
          // Ignora clientes con URL no interpretable.
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
