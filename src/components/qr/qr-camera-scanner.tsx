"use client";

import { Camera, CameraOff } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type CameraScannerHandle = { stop(): Promise<void>; clear(): void };

export interface QrCameraToggleButtonProps {
  open: boolean;
  onToggle: () => void;
  disabled?: boolean;
  openLabel?: string;
  closeLabel?: string;
  className?: string;
}

/** Botón accesible (≥ 44 px) para abrir o cerrar la cámara de escaneo QR. */
export function QrCameraToggleButton({
  open,
  onToggle,
  disabled = false,
  openLabel = "Escanear con cámara",
  closeLabel = "Cerrar cámara",
  className,
}: QrCameraToggleButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={
        className ??
        "border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white px-3.5 text-sm font-bold disabled:opacity-50"
      }
    >
      {open ? (
        <>
          <CameraOff className="size-4 shrink-0" aria-hidden="true" />
          {closeLabel}
        </>
      ) : (
        <>
          <Camera className="size-4 shrink-0" aria-hidden="true" />
          {openLabel}
        </>
      )}
    </button>
  );
}

export interface QrCameraScannerProps {
  onScan: (text: string) => void;
  disabled?: boolean;
  /** Estado controlado opcional; si se omite, el componente maneja su propio estado. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Si es true, oculta el botón interno (cuando el padre coloca `QrCameraToggleButton` aparte). */
  hideTrigger?: boolean;
  openLabel?: string;
  closeLabel?: string;
  activeHint?: string;
  errorMessage?: string;
  /** Si es true, cierra la cámara automáticamente después de leer un QR. */
  autoCloseOnScan?: boolean;
  /** Identificador del contenedor del lector (opcional). */
  elementId?: string;
}

/**
 * Lector de QR con cámara (`html5-qrcode` cargado de forma diferida al abrir).
 * Maneja errores de permiso, evita lecturas duplicadas consecutivas y limpia la cámara al desmontar.
 * Nunca guarda ni muestra en pantalla el contenido del QR leído.
 */
export function QrCameraScanner({
  onScan,
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  openLabel = "Escanear con cámara",
  closeLabel = "Cerrar cámara",
  activeHint = "Cámara activa · apunta al QR del pasajero",
  errorMessage = "No se pudo abrir la cámara. Revisa el permiso en tu navegador.",
  autoCloseOnScan = false,
  elementId,
}: QrCameraScannerProps) {
  const rawId = useId();
  const containerId = elementId ?? `qr-camera-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [internalOpen, setInternalOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<CameraScannerHandle | null>(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const isControlled = controlledOpen !== undefined;
  const cameraOn = isControlled ? controlledOpen : internalOpen;

  const setCameraOn = (next: boolean) => {
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    let lastText = "";
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      try {
        setCameraError(null);
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (text) => {
            if (text === lastText) return;
            lastText = text;
            onScanRef.current(text);
            if (autoCloseOnScan) {
              setCameraOn(false);
              return;
            }
            if (resetTimer) clearTimeout(resetTimer);
            resetTimer = setTimeout(() => {
              lastText = "";
            }, 3000);
          },
          () => {},
        );
      } catch {
        if (!cancelled) {
          setCameraError(errorMessage);
          setCameraOn(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (resetTimer) clearTimeout(resetTimer);
      const scanner = scannerRef.current;
      scannerRef.current = null;
      scanner
        ?.stop()
        .then(() => scanner.clear())
        .catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn, containerId, autoCloseOnScan, errorMessage]);

  return (
    <>
      {!hideTrigger && (
        <QrCameraToggleButton
          open={cameraOn}
          disabled={disabled}
          openLabel={openLabel}
          closeLabel={closeLabel}
          onToggle={() => {
            setCameraError(null);
            setCameraOn(!cameraOn);
          }}
        />
      )}

      {cameraOn && (
        <div className="overflow-hidden rounded-xl bg-[#0f2433] p-3">
          <div id={containerId} className="mx-auto w-full max-w-sm" />
          <p className="mt-2 text-center text-xs text-white/80">{activeHint}</p>
        </div>
      )}

      {cameraError && (
        <p role="alert" className="bg-danger-bg text-danger-ink rounded-xl p-3 text-xs font-bold">
          {cameraError}
        </p>
      )}
    </>
  );
}
