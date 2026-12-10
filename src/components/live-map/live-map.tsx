"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { AlertTriangle, Car, Clock, Maximize2, Navigation, Ship, Users, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import type { LiveMap as LiveMapData, LiveVessel } from "@/application/map/get-live-map";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CROSSING_MAP_BEARING,
  CROSSING_ROUTE_POINTS,
  DOCK_COORDINATES,
} from "@/domain/map/crossing-route";

const WORKER_PATH = "/vendor/maplibre-gl-worker.mjs";

/** Cada 7 s, dentro del rango de 5 a 10 s que pide RF-078. */
const POLL_MS = 7_000;

/** Duración de la interpolación suave del marcador al recibir una nueva posición. */
const INTERPOLATION_MS = 1_400;

/** Mapa de OpenStreetMap (gratuito, sin llave). Su licencia exige mostrar el crédito. */
const OSM_STYLE = {
  version: 8 as const,
  sources: {
    osm: {
      type: "raster" as const,
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© Colaboradores de OpenStreetMap",
    },
  },
  layers: [{ id: "osm", type: "raster" as const, source: "osm" }],
};

const ROUTE_SOURCE_ID = "crossing-route";
const ROUTE_LAYER_ID = "crossing-route-line";

const SPANISH_LOCALE = {
  "CooperativeGesturesHandler.WindowsHelpText": "Usa Ctrl + rueda para acercar el mapa",
  "CooperativeGesturesHandler.MacHelpText": "Usa ⌘ + rueda para acercar el mapa",
  "CooperativeGesturesHandler.MobileHelpText": "Usa dos dedos para mover el mapa",
};

type MapLibre = typeof import("maplibre-gl");
type MapInstance = InstanceType<MapLibre["Map"]>;
type MarkerInstance = InstanceType<MapLibre["Marker"]>;

interface AnimatedVesselMarker {
  marker: MarkerInstance;
  element: HTMLElement;
  lng: number;
  lat: number;
  rafId: number | null;
}

function resolveVesselColor(color: string | null | undefined, stale: boolean): string {
  if (stale) return "#64748b";
  if (!color) return "#0b5e70";
  const normalized = color.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) return normalized;
  if (normalized.includes("azul")) return "#1d5fa7";
  if (normalized.includes("roj")) return "#c8452b";
  if (normalized.includes("verd")) return "#1e6b3a";
  if (normalized.includes("amarill") || normalized.includes("dorad")) return "#c27803";
  if (normalized.includes("naranj")) return "#c85a17";
  if (normalized.includes("morad") || normalized.includes("violet")) return "#6d28d9";
  if (normalized.includes("gris")) return "#475569";
  if (normalized.includes("blanc")) return "#0b3c5d";
  return "#0b5e70";
}

function shortVesselCode(code: string): string {
  return code.replaceAll("-", "").slice(0, 4).toUpperCase();
}

function formatKind(kind: "BOAT" | "FERRY"): string {
  return kind === "FERRY" ? "Transbordador" : "Lancha";
}

function createDockMarkerElement(dockName: string): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.setAttribute("role", "img");
  wrapper.setAttribute("aria-label", `Muelle ${dockName}`);
  wrapper.style.cssText =
    "display:flex;align-items:center;gap:6px;pointer-events:auto;user-select:none;";

  const badge = document.createElement("span");
  badge.style.cssText = [
    "display:inline-flex;align-items:center;justify-content:center",
    "width:28px;height:28px;border-radius:9999px",
    "background:#0b3c5d;color:#ffffff;border:2px solid #ffffff",
    "box-shadow:0 2px 6px rgba(11,60,93,0.35);flex-shrink:0;",
  ].join(";");
  badge.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="3"/><line x1="12" y1="8" x2="12" y2="21"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/></svg>';

  const label = document.createElement("span");
  label.textContent = `Muelle ${dockName}`;
  label.style.cssText = [
    "background:rgba(255,255,255,0.95);color:#0f2433",
    "font-size:11px;font-weight:700;line-height:1.15;white-space:nowrap",
    "padding:3px 7px;border-radius:8px;border:1px solid #d5dee5",
    "box-shadow:0 1px 4px rgba(15,36,51,0.16);",
  ].join(";");

  wrapper.append(badge, label);
  return wrapper;
}

function buildVesselSvg(kind: "BOAT" | "FERRY"): string {
  if (kind === "FERRY") {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16h18l-2 4H5l-2-4Z"/><path d="M5 16v-5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5"/><path d="M8 9V6h8v3"/><path d="M9 12h6"/></svg>';
  }
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18c2 1 4 1 6 0s4-1 6 0 4 1 6 0"/><path d="M4 15l2-6h12l2 6"/><path d="M12 4v5"/><path d="M9 9h6"/></svg>';
}

function createVesselMarkerElement(
  vessel: LiveVessel,
  onSelect: (departureId: string) => void,
): HTMLButtonElement {
  const color = resolveVesselColor(vessel.vesselColor, vessel.stale);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", `Ver detalles de ${vessel.vesselName}`);
  btn.title = `${vessel.vesselName} · ${vessel.originDockName} → ${vessel.destinationDockName}`;
  btn.style.cssText = [
    "position:relative;display:inline-flex;align-items:center;justify-content:center",
    "width:44px;height:44px;padding:0;border:0;background:transparent;cursor:pointer;",
  ].join(";");
  btn.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect(vessel.departureId);
  });

  if (!vessel.stale) {
    const pulse = document.createElement("span");
    pulse.className = "vessel-marker-pulse";
    pulse.setAttribute("aria-hidden", "true");
    pulse.style.cssText = [
      "position:absolute;width:36px;height:36px;border-radius:9999px",
      `background:${color};opacity:0.4;pointer-events:none;`,
    ].join(";");
    btn.appendChild(pulse);
  }

  const circle = document.createElement("span");
  circle.setAttribute("aria-hidden", "true");
  circle.style.cssText = [
    "position:relative;display:flex;align-items:center;justify-content:center",
    "width:34px;height:34px;border-radius:9999px;color:#ffffff",
    `background:${color};border:2px solid #ffffff`,
    "box-shadow:0 2px 8px rgba(15,36,51,0.35);",
  ].join(";");
  circle.innerHTML = buildVesselSvg(vessel.vesselKind);

  const codePill = document.createElement("span");
  codePill.setAttribute("aria-hidden", "true");
  codePill.textContent = shortVesselCode(vessel.vesselCode);
  codePill.style.cssText = [
    "position:absolute;bottom:-4px;left:50%;transform:translateX(-50%)",
    "background:#0f2433;color:#ffffff;font-size:9px;font-weight:700;line-height:1",
    "padding:2px 4px;border-radius:4px;border:1px solid #ffffff;letter-spacing:0.02em;",
  ].join(";");

  btn.append(circle, codePill);
  return btn;
}

/**
 * Mapa en vivo (RF-077 a RF-081) girado para mostrar la ruta de cruce en vertical
 * (Coatzacoalcos abajo, Villa Allende arriba). MapLibre se carga solo en el navegador;
 * si el equipo no soporta WebGL, la lista de abajo sigue mostrando todo.
 */
export function LiveMap({
  initial,
  showOccupancy,
  embedded = false,
  layout = "stack",
  inModal = false,
  expandable,
  externalData,
  externalOffline,
}: {
  initial: LiveMapData;
  showOccupancy: boolean;
  /** true cuando va incrustado en el inicio del pasajero (~360 px de alto). */
  embedded?: boolean;
  /** "sidebar" coloca la lista de embarcaciones a un lado en escritorio (vista de administración). */
  layout?: "stack" | "sidebar";
  /** true cuando se monta dentro del modal ampliado (ocupa todo el alto disponible). */
  inModal?: boolean;
  /** Muestra el botón "Ampliar mapa" (por defecto solo en el mapa incrustado del pasajero). */
  expandable?: boolean;
  /** Datos compartidos desde el mapa padre para evitar consultas duplicadas en el modal. */
  externalData?: LiveMapData;
  /** Estado sin conexión compartido desde el mapa padre cuando `externalData` está presente. */
  externalOffline?: boolean;
}) {
  const canExpand = (expandable ?? embedded) && !inModal;
  const [polledData, setPolledData] = useState(initial);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [polledOffline, setPolledOffline] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const data = externalData ?? polledData;
  const offline = externalOffline ?? polledOffline;

  const containerRef = useRef<HTMLDivElement>(null);
  const initialDocksRef = useRef(initial.docks);
  const mapRef = useRef<{ lib: MapLibre; map: MapInstance } | null>(null);
  const dockMarkersRef = useRef<MarkerInstance[]>([]);
  const vesselMarkersRef = useRef<Map<string, AnimatedVesselMarker>>(new Map());
  const prefersReducedMotionRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const modalTitleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (expanded) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      expandButtonRef.current?.focus();
    }
  }, [expanded]);

  const selectedVessel =
    selectedId !== null ? (data.vessels.find((v) => v.departureId === selectedId) ?? null) : null;

  // 1) Consultas periódicas sin recargar la página (RF-078).
  // Si el modal recibe `externalData` del mapa padre, no duplica el intervalo.
  const usesExternalData = externalData !== undefined;
  useEffect(() => {
    if (usesExternalData) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/mapa", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as LiveMapData;
        if (active) {
          setPolledData(body);
          setPolledOffline(false);
        }
      } catch {
        if (active) setPolledOffline(true);
      }
    };
    const id = setInterval(refresh, POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [usesExternalData]);

  // 2) Crear el mapa una sola vez, girado al rumbo de la ruta (Coatza abajo, Allende arriba).
  useEffect(() => {
    prefersReducedMotionRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;
    const markersAtMount = vesselMarkersRef.current;

    (async () => {
      try {
        const lib = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;
        lib.setWorkerUrl(new URL(WORKER_PATH, window.location.origin).href);

        const routeLngs = CROSSING_ROUTE_POINTS.map((p) => p.longitude);
        const routeLats = CROSSING_ROUTE_POINTS.map((p) => p.latitude);
        const fallbackCenter: [number, number] = [
          (DOCK_COORDINATES.COA.longitude + DOCK_COORDINATES.VAL.longitude) / 2,
          (DOCK_COORDINATES.COA.latitude + DOCK_COORDINATES.VAL.latitude) / 2,
        ];

        const map = new lib.Map({
          container: containerRef.current,
          style: OSM_STYLE,
          center: fallbackCenter,
          zoom: 15.2,
          bearing: CROSSING_MAP_BEARING,
          pitch: 0,
          dragRotate: false,
          touchPitch: false,
          cooperativeGestures: true,
          locale: SPANISH_LOCALE,
          attributionControl: { compact: true },
        });

        map.touchZoomRotate.disableRotation();
        map.addControl(
          new lib.NavigationControl({ showCompass: false }),
          embedded ? "bottom-right" : "top-right",
        );

        map.on("load", () => {
          if (cancelled) return;
          if (inModal) {
            map.resize();
          }
          if (!map.getSource(ROUTE_SOURCE_ID)) {
            map.addSource(ROUTE_SOURCE_ID, {
              type: "geojson",
              data: {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: CROSSING_ROUTE_POINTS.map((p) => [p.longitude, p.latitude]),
                },
              },
            });
            map.addLayer({
              id: ROUTE_LAYER_ID,
              type: "line",
              source: ROUTE_SOURCE_ID,
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": "#0b5e70",
                "line-width": 3.5,
                "line-dasharray": [2.2, 2.2],
                "line-opacity": 0.9,
              },
            });
          }

          const initialDocks = initialDocksRef.current;
          const allLngs = [...routeLngs, ...initialDocks.map((d) => d.longitude)];
          const allLats = [...routeLats, ...initialDocks.map((d) => d.latitude)];
          const bounds: [[number, number], [number, number]] = [
            [Math.min(...allLngs), Math.min(...allLats)],
            [Math.max(...allLngs), Math.max(...allLats)],
          ];

          map.fitBounds(bounds, {
            padding: { top: 56, bottom: 56, left: 68, right: 68 },
            bearing: CROSSING_MAP_BEARING,
            maxZoom: 16,
            animate: false,
          });
          if (inModal) {
            window.requestAnimationFrame(() => {
              if (!cancelled) map.resize();
            });
          }
          setMapReady(true);
        });

        map.on("error", () => {
          // Un mosaico que no carga no debe tirar la pantalla; el mapa sigue usable.
        });

        mapRef.current = { lib, map };
      } catch {
        if (!cancelled) setMapError(true);
      }
    })();

    return () => {
      cancelled = true;
      for (const entry of markersAtMount.values()) {
        if (entry.rafId !== null) window.cancelAnimationFrame(entry.rafId);
        entry.marker.remove();
      }
      markersAtMount.clear();
      for (const marker of dockMarkersRef.current) marker.remove();
      dockMarkersRef.current = [];
      mapRef.current?.map.remove();
      mapRef.current = null;
    };
  }, [embedded, inModal]);

  // 3) Mantener marcadores de muelles y animar suavemente los de embarcaciones.
  useEffect(() => {
    const current = mapRef.current;
    if (!current) return;

    // Muelles (se crean una vez si aún no están)
    if (dockMarkersRef.current.length === 0 && data.docks.length > 0) {
      dockMarkersRef.current = data.docks.map((dock) =>
        new current.lib.Marker({
          element: createDockMarkerElement(dock.name),
          anchor: "left",
        })
          .setLngLat([dock.longitude, dock.latitude])
          .addTo(current.map),
      );
    }

    const activeIds = new Set<string>();
    const mapStore = vesselMarkersRef.current;
    const reduceMotion = prefersReducedMotionRef.current;

    for (const vessel of data.vessels) {
      if (!vessel.position) continue;
      activeIds.add(vessel.departureId);

      const targetLng = vessel.position.longitude;
      const targetLat = vessel.position.latitude;
      const existing = mapStore.get(vessel.departureId);

      if (!existing) {
        const el = createVesselMarkerElement(vessel, (id) => setSelectedId(id));
        const marker = new current.lib.Marker({ element: el, anchor: "center" })
          .setLngLat([targetLng, targetLat])
          .addTo(current.map);
        mapStore.set(vessel.departureId, {
          marker,
          element: el,
          lng: targetLng,
          lat: targetLat,
          rafId: null,
        });
        continue;
      }

      const moved =
        Math.abs(existing.lng - targetLng) > 1e-7 || Math.abs(existing.lat - targetLat) > 1e-7;
      if (!moved) continue;

      if (existing.rafId !== null) {
        window.cancelAnimationFrame(existing.rafId);
        existing.rafId = null;
      }

      if (reduceMotion) {
        existing.lng = targetLng;
        existing.lat = targetLat;
        existing.marker.setLngLat([targetLng, targetLat]);
        continue;
      }

      const startLng = existing.lng;
      const startLat = existing.lat;
      const startedAt = performance.now();

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startedAt) / INTERPOLATION_MS);
        const eased = 1 - (1 - rawT) ** 3;
        const nextLng = startLng + (targetLng - startLng) * eased;
        const nextLat = startLat + (targetLat - startLat) * eased;
        existing.lng = nextLng;
        existing.lat = nextLat;
        existing.marker.setLngLat([nextLng, nextLat]);
        if (rawT < 1) {
          existing.rafId = window.requestAnimationFrame(step);
        } else {
          existing.rafId = null;
        }
      };

      existing.rafId = window.requestAnimationFrame(step);
    }

    // Quitar marcadores de viajes que ya terminaron o perdieron posición.
    for (const [id, entry] of mapStore.entries()) {
      if (!activeIds.has(id)) {
        if (entry.rafId !== null) window.cancelAnimationFrame(entry.rafId);
        entry.marker.remove();
        mapStore.delete(id);
      }
    }
  }, [data, mapReady]);

  const isSidebar = layout === "sidebar";
  const overdueVessels = showOccupancy ? data.vessels.filter((v) => v.overdue) : [];
  const mapHeightClass = inModal
    ? "h-full min-h-[320px] flex-1"
    : embedded
      ? "h-[360px]"
      : isSidebar
        ? "h-[60vh] min-h-[440px]"
        : "h-[55vh] min-h-80";

  const mapBox = (
    <div className={inModal ? "flex h-full flex-1 flex-col gap-2" : "flex flex-col gap-3"}>
      {mapError ? (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          Este equipo no puede mostrar el mapa. La misma información está disponible en la lista.
        </p>
      ) : (
        <div
          className={`border-line relative w-full overflow-hidden rounded-2xl border bg-white ${mapHeightClass}`}
        >
          {/* Skeleton mientras termina de cargar MapLibre */}
          {!mapReady && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/90 p-3">
              <Skeleton className="h-full w-full rounded-xl" />
            </div>
          )}

          <div
            ref={containerRef}
            aria-label="Mapa de los muelles y las embarcaciones en tránsito"
            className="h-full w-full"
          />

          {/* Insignia "En vivo" */}
          <div className="pointer-events-none absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/92 px-2.5 py-1 text-xs font-bold text-[#1e4d2e] shadow-xs backdrop-blur-xs">
            <span aria-hidden="true" className="live-dot-pulse size-2 rounded-full bg-[#1e6b3a]" />
            En vivo
          </div>

          {/* Botón "Ampliar mapa" en el mapa incrustado */}
          {canExpand && (
            <button
              ref={expandButtonRef}
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Ampliar mapa"
              title="Ampliar mapa"
              className="pressable border-line text-ink hover:border-brand/40 hover:text-brand focus-visible:ring-brand-accent/40 absolute top-3 right-3 z-20 flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white/95 shadow-[0_2px_8px_rgb(15_36_51/0.16)] backdrop-blur-xs outline-none focus-visible:ring-4"
            >
              <Maximize2 className="size-5" aria-hidden="true" />
            </button>
          )}

          {/* Popup accesible con los detalles de la embarcación seleccionada */}
          {selectedVessel ? (
            <div
              role="dialog"
              aria-label={`Detalles de ${selectedVessel.vesselName}`}
              className="border-line absolute right-3 bottom-3 left-3 z-30 rounded-2xl border bg-white/96 p-3.5 shadow-[0_8px_24px_rgb(15_36_51/0.18)] backdrop-blur-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="bg-brand rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      {selectedVessel.vesselCode}
                    </span>
                    <span className="text-brand-accent text-xs font-bold">
                      {formatKind(selectedVessel.vesselKind)}
                    </span>
                    {selectedVessel.vesselColor ? (
                      <span className="text-ink-muted text-xs">· {selectedVessel.vesselColor}</span>
                    ) : null}
                  </div>
                  <p className="font-heading text-ink mt-1 truncate text-base font-bold">
                    {selectedVessel.vesselName}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Cerrar detalles"
                  className="text-ink-muted hover:text-ink hover:bg-surface focus-visible:ring-brand-accent/40 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none focus-visible:ring-2"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                <p className="text-ink col-span-2 flex items-center gap-1.5 font-medium">
                  <Navigation className="text-brand-accent size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedVessel.originDockName} → {selectedVessel.destinationDockName}
                  </span>
                </p>

                {selectedVessel.driverFirstName ? (
                  <p className="text-ink-muted flex items-center gap-1.5">
                    <Ship className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Chofer: {selectedVessel.driverFirstName}</span>
                  </p>
                ) : null}

                <p className="text-ink flex items-center gap-1.5 font-semibold tabular-nums">
                  <Users className="text-brand-accent size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedVessel.occupiedSeats} / {selectedVessel.passengerCapacity} pasajeros
                  </span>
                </p>

                {selectedVessel.vesselKind === "FERRY" &&
                selectedVessel.vehiclesCapacity !== null &&
                selectedVessel.vehiclesCapacity > 0 ? (
                  <p className="text-ink flex items-center gap-1.5 font-semibold tabular-nums">
                    <Car className="text-brand-accent size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedVessel.vehiclesOccupied ?? 0} / {selectedVessel.vehiclesCapacity}{" "}
                      vehículos
                    </span>
                  </p>
                ) : null}

                <p className="text-brand flex items-center gap-1.5 font-bold tabular-nums">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Llega en {selectedVessel.arrival.label}</span>
                </p>

                <p className="text-ink-muted col-span-2 text-[11px] tabular-nums">
                  {selectedVessel.lastUpdateLabel
                    ? `Ubicación ${selectedVessel.lastUpdateLabel}`
                    : "Todavía no llega su ubicación"}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {offline && (
        <p role="status" className="text-xs text-amber-800">
          Sin conexión: se muestra la última información recibida.
        </p>
      )}
    </div>
  );

  const listSection = (
    <section
      aria-labelledby="in-transit-heading"
      className={`flex flex-col gap-2.5 ${
        isSidebar ? "border-line rounded-2xl border bg-white p-4 shadow-xs" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="in-transit-heading"
          className="font-heading text-ink text-sm font-bold tracking-wide uppercase"
        >
          En camino ({data.vessels.length})
        </h2>
        {showOccupancy && (
          <span className="text-ink-muted text-[11px] font-semibold">Actualiza cada 7 s</span>
        )}
      </div>
      {data.vessels.length === 0 ? (
        <p className="text-ink-muted text-sm">Ninguna embarcación está cruzando en este momento.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {data.vessels.map((v) => {
            const pct =
              v.passengerCapacity > 0
                ? Math.min(100, Math.round((v.occupiedSeats / v.passengerCapacity) * 100))
                : 0;
            const isSelected = selectedId === v.departureId;
            return (
              <li key={v.departureId}>
                <button
                  type="button"
                  onClick={() => setSelectedId(v.departureId)}
                  className={`flex w-full cursor-pointer flex-col gap-2 rounded-2xl border bg-white p-3 text-left transition-colors ${
                    v.overdue && showOccupancy
                      ? "border-[#a32020] bg-red-50/40"
                      : isSelected
                        ? "border-brand-accent ring-brand-accent/40 ring-2"
                        : "border-line hover:border-brand/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="bg-surface text-ink border-line rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold">
                          {v.vesselCode}
                        </span>
                        <p className="text-ink truncate font-bold">{v.vesselName}</p>
                      </div>
                      <p className="text-ink-muted mt-0.5 text-xs">
                        {v.originDockName} → {v.destinationDockName}
                      </p>
                      {showOccupancy && v.driverFirstName && (
                        <p className="text-ink-muted text-xs">Chofer: {v.driverFirstName}</p>
                      )}
                    </div>
                    <p className="text-brand shrink-0 text-right text-xs font-bold tabular-nums">
                      Llega en
                      <span className="block text-lg leading-tight">{v.arrival.label}</span>
                    </p>
                  </div>

                  {showOccupancy && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-ink font-semibold">
                          {v.occupiedSeats}/{v.passengerCapacity} a bordo
                          {v.vesselKind === "FERRY" &&
                          v.vehiclesCapacity !== null &&
                          v.vehiclesCapacity > 0
                            ? ` · ${v.vehiclesOccupied ?? 0}/${v.vehiclesCapacity} veh.`
                            : ""}
                        </span>
                        {v.minutesInTransit !== null && (
                          <span className="text-ink-muted">{v.minutesInTransit} min</span>
                        )}
                      </div>
                      <div className="bg-surface h-2 w-full overflow-hidden rounded-full">
                        <div
                          className="bg-brand-accent h-full rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {showOccupancy && v.overdue && (
                    <p className="text-danger-ink flex items-center gap-1 text-xs font-bold">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      Supera el máximo ({data.maxTripMinutes} min) · confirmar con chofer
                    </p>
                  )}

                  {v.stale && (
                    <p className="text-xs text-amber-800">
                      {v.lastUpdateLabel
                        ? `Sin señal reciente · última ubicación ${v.lastUpdateLabel}`
                        : "Todavía no llega su ubicación"}
                    </p>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <div className={inModal ? "flex h-full flex-1 flex-col gap-3" : "flex flex-col gap-4"}>
      {overdueVessels.length > 0 && (
        <div
          role="alert"
          aria-label="Alerta de viaje demorado"
          className="bg-danger-bg text-danger-ink flex flex-wrap items-center gap-3 rounded-2xl border-2 border-[#a32020] p-4 text-sm font-bold"
        >
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          <p>
            {overdueVessels.length === 1
              ? `${overdueVessels[0].vesselName} supera el tiempo máximo de cruce (${data.maxTripMinutes} min).`
              : `${overdueVessels.length} embarcaciones superan el tiempo máximo de cruce (${data.maxTripMinutes} min).`}
          </p>
        </div>
      )}

      {inModal ? (
        mapBox
      ) : isSidebar ? (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">{mapBox}</div>
          <div className="lg:col-span-4">{listSection}</div>
        </div>
      ) : (
        <>
          {mapBox}
          {listSection}
        </>
      )}

      {canExpand && (
        <dialog
          ref={dialogRef}
          aria-labelledby={modalTitleId}
          onCancel={(event) => {
            event.preventDefault();
            setExpanded(false);
          }}
          onClick={(event) => {
            if (event.target === dialogRef.current) {
              setExpanded(false);
            }
          }}
          className={`map-modal-dialog border-line text-ink m-auto max-w-none overflow-hidden rounded-2xl border bg-white p-0 shadow-2xl open:flex open:flex-col ${
            layout === "sidebar"
              ? "h-[90dvh] w-[min(96vw,1400px)]"
              : "h-[80dvh] w-[min(92vw,960px)]"
          }`}
        >
          <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-3">
            <div className="min-w-0">
              <h2
                id={modalTitleId}
                className="font-heading text-ink truncate text-base font-bold sm:text-lg"
              >
                Mapa en vivo
              </h2>
              <p className="text-ink-muted text-xs">Toca una embarcación para ver detalles</p>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Cerrar"
              className="pressable border-line text-ink hover:border-brand/40 hover:bg-surface focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white outline-none focus-visible:ring-4"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col p-3">
            {expanded ? (
              <LiveMap
                initial={data}
                externalData={data}
                externalOffline={offline}
                showOccupancy={showOccupancy}
                inModal
              />
            ) : null}
          </div>
        </dialog>
      )}
    </div>
  );
}
