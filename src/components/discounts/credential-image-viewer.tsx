"use client";

import { ExternalLink, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

interface CredentialImageViewerProps {
  src: string;
  passengerName: string;
}

/**
 * Vista previa de credencial con botón «Ampliar imagen» y clic en la miniatura.
 * Abre un `<dialog>` nativo casi a pantalla completa (96vw × 92dvh) con zoom por escala,
 * desplazamiento, cierre con Esc/clic fuera y retorno de foco.
 */
export function CredentialImageViewer({ src, passengerName }: CredentialImageViewerProps) {
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (expanded) {
      wasOpenRef.current = true;
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (dialog.open) {
        dialog.close();
      }
      expandButtonRef.current?.focus();
    }
  }, [expanded]);

  function openModal() {
    setZoom(1);
    setExpanded(true);
  }

  function closeModal() {
    setExpanded(false);
  }

  function zoomIn() {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }

  function zoomOut() {
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
  }

  function resetZoom() {
    setZoom(1);
  }

  return (
    <div>
      <button
        type="button"
        onClick={openModal}
        aria-label={`Ampliar imagen de la credencial de ${passengerName}`}
        className="border-line bg-surface group focus-visible:ring-brand/40 relative block w-full cursor-zoom-in overflow-hidden rounded-2xl border text-left outline-none focus-visible:ring-4"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`Credencial de ${passengerName}`}
          className="max-h-72 w-full object-contain transition-transform duration-200 group-hover:scale-[1.01] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      </button>

      <div className="mt-2.5 flex flex-wrap items-center gap-3">
        <button
          ref={expandButtonRef}
          type="button"
          onClick={openModal}
          className="border-line-strong text-brand hover:bg-surface focus-visible:ring-brand/30 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3.5 text-xs font-bold outline-none focus-visible:ring-3"
        >
          <Maximize2 className="size-4 shrink-0" aria-hidden="true" />
          Ampliar imagen
        </button>

        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="text-brand-accent hover:text-brand inline-flex min-h-11 items-center gap-1 px-2 text-xs font-bold hover:underline"
        >
          Abrir en nueva pestaña
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          closeModal();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            closeModal();
          }
        }}
        className="map-modal-dialog fixed inset-0 m-auto h-[92dvh] w-[96vw] max-w-none overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/95 p-0 text-white shadow-2xl backdrop:bg-slate-950/80 backdrop:backdrop-blur-md"
      >
        {expanded ? (
          <div className="flex h-full w-full flex-col">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-2.5">
              <h3 id={titleId} className="font-heading truncate text-sm font-bold text-white">
                Credencial de {passengerName}
              </h3>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={zoomOut}
                  disabled={zoom <= MIN_ZOOM}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ZoomOut className="size-4 shrink-0" aria-hidden="true" />
                  <span>Alejar</span>
                </button>

                <button
                  type="button"
                  onClick={resetZoom}
                  disabled={zoom === 1}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-white tabular-nums hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Tamaño real ({Math.round(zoom * 100)}%)</span>
                </button>

                <button
                  type="button"
                  onClick={zoomIn}
                  disabled={zoom >= MAX_ZOOM}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ZoomIn className="size-4 shrink-0" aria-hidden="true" />
                  <span>Acercar</span>
                </button>

                <button
                  type="button"
                  onClick={closeModal}
                  className="ml-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-slate-950 hover:bg-slate-200"
                >
                  <X className="size-4 shrink-0" aria-hidden="true" />
                  <span>Cerrar</span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-auto p-4">
              <div
                className={
                  zoom > 1
                    ? "inline-block min-h-full min-w-full"
                    : "flex h-full w-full items-center justify-center"
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`Credencial ampliada de ${passengerName}`}
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: zoom > 1 ? "top left" : "center center",
                  }}
                  className="max-h-[calc(92dvh-5.5rem)] max-w-full object-contain transition-transform duration-150 motion-reduce:transition-none"
                />
              </div>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
