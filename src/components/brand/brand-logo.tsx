import Image from "next/image";

import logo from "../../../public/brand/logo-paso-de-lanchas-640.png";

/**
 * Logo de Paso de Lanchas (lanchas, olas y sol). Debe estar presente en toda la app:
 * login, encabezados y menús. Fondo transparente: funciona sobre claro y sobre azul marino.
 */
export function BrandLogo({
  width = 160,
  priority = false,
  className,
  decorative = false,
}: {
  /** Ancho en px; la altura sale de la proporción del logo (~2.5:1). */
  width?: number;
  /** true en la pantalla donde es lo primero que se ve (login). */
  priority?: boolean;
  className?: string;
  /** true si junto al logo ya está escrito "Paso de Lanchas" (evita repetirlo al lector de pantalla). */
  decorative?: boolean;
}) {
  return (
    <Image
      src={logo}
      alt={decorative ? "" : "Paso de Lanchas"}
      width={width}
      height={Math.round((width * logo.height) / logo.width)}
      priority={priority}
      className={className}
      // Ya viene a 640 px y comprimido (30 KB): se sirve tal cual. Así no se ocupa el
      // optimizador de imágenes en cada visita, que compite por CPU con el login (Argon2).
      unoptimized
    />
  );
}
