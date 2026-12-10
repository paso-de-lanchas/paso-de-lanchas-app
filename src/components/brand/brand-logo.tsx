import Image from "next/image";

import logoOnLight from "../../../public/brand/logo-paso-de-lanchas-640.png";
import logoOnDark from "../../../public/brand/logo-paso-de-lanchas-claro-640.png";

/**
 * Logo de Paso de Lanchas (lancha con sol, olas y faro). Debe estar presente en toda la app:
 * login, encabezados y menús. Fondo transparente. El barco del logo original es azul marino y se
 * pierde sobre el fondo de marca, así que sobre fondos oscuros se usa la versión clara (barco blanco).
 */
export function BrandLogo({
  width = 160,
  priority = false,
  className,
  decorative = false,
  tone = "onDark",
}: {
  /** Ancho en px; la altura sale de la proporción del logo (~1.56:1). */
  width?: number;
  /** "onDark" (predeterminado) sobre azul marino; "onLight" sobre fondos claros. */
  tone?: "onDark" | "onLight";
  /** true en la pantalla donde es lo primero que se ve (login). */
  priority?: boolean;
  className?: string;
  /** true si junto al logo ya está escrito "Paso de Lanchas" (evita repetirlo al lector de pantalla). */
  decorative?: boolean;
}) {
  const logo = tone === "onDark" ? logoOnDark : logoOnLight;
  return (
    <Image
      src={logo}
      alt={decorative ? "" : "Paso de Lanchas"}
      width={width}
      height={Math.round((width * logo.height) / logo.width)}
      priority={priority}
      className={className}
      // Ya viene a 640 px y comprimido (~20 KB): se sirve tal cual. Así no se ocupa el
      // optimizador de imágenes en cada visita, que compite por CPU con el login (Argon2).
      unoptimized
    />
  );
}
