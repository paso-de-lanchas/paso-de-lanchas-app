// Qué puede guardar el service worker. Lista PERMITIDA: lo que no coincida no se cachea.
// Solo archivos estáticos de la compilación; nunca páginas, datos de React ni /api.
const STATIC_PATH = /^\/(_next\/static\/|icons\/)/;

export function isCacheableAsset(input: {
  pathname: string;
  search: string;
  sameOrigin: boolean;
}): boolean {
  if (!input.sameOrigin) return false;
  if (input.search.includes("_rsc")) return false; // los datos de React llevan información del usuario
  return STATIC_PATH.test(input.pathname);
}

/** Navegaciones que, sin conexión, muestran la página de respaldo: solo la sección del pasajero. */
export function isOfflineFallbackPage(input: { pathname: string; destination: string }): boolean {
  return (
    input.destination === "document" &&
    (input.pathname === "/pasajero" || input.pathname.startsWith("/pasajero/"))
  );
}
