import type { ReactNode } from "react";

export interface ScrollTableProps {
  /** Etiqueta accesible para la región desplazable (lectores de pantalla y foco por teclado). */
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Contenedor desplazable en ambos ejes con alto máximo relativo a la ventana y encabezado fijo.
 * Mantiene la barra horizontal siempre visible mientras se recorren tablas anchas con muchas filas.
 */
export function ScrollTable({ label, children, className }: ScrollTableProps) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={
        "focus-visible:ring-brand-accent/50 max-h-[max(16rem,calc(100dvh-14rem))] overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset print:max-h-none print:overflow-visible [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-white " +
        (className ?? "")
      }
    >
      {children}
    </div>
  );
}
