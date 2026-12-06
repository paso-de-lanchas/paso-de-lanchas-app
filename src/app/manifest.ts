import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Paso de Lanchas",
    short_name: "Paso de Lanchas",
    description: "Paso de lanchas y transbordador entre Coatzacoalcos y Villa Allende",
    // Abre en la sección del pasajero: sin conexión muestra la página de respaldo; sin sesión, el
    // proxy lo lleva al login.
    start_url: "/pasajero",
    id: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "es-MX",
    theme_color: "#0B3C5D",
    background_color: "#F3F6F8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
