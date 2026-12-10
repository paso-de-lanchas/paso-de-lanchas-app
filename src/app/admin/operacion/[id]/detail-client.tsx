"use client";

import { ArrowLeft, Download, Printer, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import type { DepartureBoardingItem } from "@/application/departures/ports";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { SHORT_REASON_INPUT_PROPS } from "@/domain/shared/input-limits";

import { cancelDepartureAction } from "./actions";

interface DepartureDetailProps {
  departure: {
    id: string;
    vesselName: string;
    vesselCode: string;
    vesselKind: "BOAT" | "FERRY";
    driverName: string | null;
    originDockName: string;
    destinationDockName: string;
    status: DepartureStatus;
    passengerCapacity: number;
    occupiedSeats: number;
    boardingStartedAt: string | null;
    cancelReason: string | null;
  };
  boardings: DepartureBoardingItem[];
  initialCancelOpen?: boolean;
}

type PassengerFilter = "ALL" | "QR" | "CASH" | "DISCOUNT";

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const STATUS_LABEL: Record<DepartureStatus, string> = {
  QUEUED: "En fila",
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado",
  IN_TRANSIT: "En tránsito",
  FINISHED: "Finalizado",
  CANCELLED: "Cancelada",
};

const CATEGORY_LABEL: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

const BOARDING_STATUS_LABEL: Record<DepartureBoardingItem["status"], string> = {
  BOARDED: "Abordado",
  CANCELLED: "Cancelado",
  REASSIGNED: "Reasignado",
};

export function DepartureDetailClient({
  departure,
  boardings,
  initialCancelOpen = false,
}: DepartureDetailProps) {
  const router = useRouter();
  const canCancel =
    departure.status === "QUEUED" ||
    departure.status === "BOARDING" ||
    departure.status === "BOARDING_CLOSED";

  const [filter, setFilter] = useState<PassengerFilter>("ALL");
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(Boolean(initialCancelOpen && canCancel));
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const cancelReasonRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCancelOpen && canCancel && cancelReasonRef.current) {
      cancelReasonRef.current.scrollIntoView({ behavior: "auto", block: "center" });
      cancelReasonRef.current.focus();
    }
  }, [initialCancelOpen, canCancel]);

  const qrCount = boardings.filter((b) => !b.isTicketOffice && b.paymentMethod !== "CASH").length;
  const cashCount = boardings.filter((b) => b.isTicketOffice || b.paymentMethod === "CASH").length;
  const discountCount = boardings.filter(
    (b) => b.fareCategory === "STUDENT" || b.fareCategory === "INAPAM",
  ).length;

  const filtered = boardings.filter((item) => {
    if (filter === "ALL") return true;
    if (filter === "QR") return !item.isTicketOffice && item.paymentMethod !== "CASH";
    if (filter === "CASH") return item.isTicketOffice || item.paymentMethod === "CASH";
    return item.fareCategory === "STUDENT" || item.fareCategory === "INAPAM";
  });

  const handleConfirmCancel = () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setFeedback({
        ok: false,
        message: "El motivo de cancelación es obligatorio.",
      });
      return;
    }

    startTransition(async () => {
      const res = await cancelDepartureAction({
        departureId: departure.id,
        cancelReason: trimmed,
      });
      setFeedback(res);
      if (res.ok) {
        setConfirmOpen(false);
        setReason("");
        router.refresh();
      }
    });
  };

  const filterButtons: Array<{ id: PassengerFilter; label: string }> = [
    { id: "ALL", label: `Todos (${boardings.length})` },
    { id: "QR", label: `Con QR (${qrCount})` },
    { id: "CASH", label: `Boleto en efectivo (${cashCount})` },
    { id: "DISCOUNT", label: `Con descuento (${discountCount})` },
  ];

  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <Link
          href="/admin/operacion"
          className="text-brand-accent hover:text-brand inline-flex items-center gap-1.5 text-sm font-bold hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver a Operación del muelle
        </Link>
      </div>

      {/* Encabezado */}
      <section className="border-line rounded-2xl border bg-white p-5 shadow-xs print:border-0 print:p-0 print:shadow-none">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-surface text-brand rounded-full px-2.5 py-0.5 text-xs font-bold">
                {STATUS_LABEL[departure.status]}
              </span>
              {departure.vesselCode && (
                <span className="text-ink-muted font-mono text-xs font-bold">
                  {departure.vesselCode}
                </span>
              )}
            </div>
            <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
              Pasajeros · {departure.vesselName} → {departure.destinationDockName}
            </h1>
            <p className="text-ink-muted text-sm">
              {departure.boardingStartedAt
                ? `Abordando desde ${timeFormat.format(new Date(departure.boardingStartedAt))} · `
                : ""}
              {departure.driverName ? `Chofer: ${departure.driverName} · ` : ""}
              <strong className="text-ink tabular-nums">
                {departure.occupiedSeats} de {departure.passengerCapacity}
              </strong>{" "}
              lugares ocupados
            </p>
            {departure.cancelReason && (
              <p className="text-danger-ink mt-1 text-sm font-semibold">
                Motivo de cancelación: {departure.cancelReason}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimir lista
            </button>
            <a
              href={`/api/admin/salidas/${departure.id}/pasajeros.csv`}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <Download className="size-4" aria-hidden="true" />
              Exportar CSV
            </a>
            {canCancel && (
              <button
                type="button"
                onClick={() => setConfirmOpen((prev) => !prev)}
                disabled={isPending}
                className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
              >
                <XCircle className="size-4" aria-hidden="true" />
                Cancelar salida
              </button>
            )}
          </div>
        </div>

        {confirmOpen && canCancel && (
          <div className="bg-danger-bg border-danger-ink/40 mt-4 space-y-3 rounded-2xl border-2 p-4 print:hidden">
            <p className="font-heading text-danger-ink text-base font-bold">
              ¿Cancelar la salida de {departure.vesselName}?
            </p>
            <p className="text-danger-ink text-sm">
              Se reembolsará el importe al saldo de los pasajeros con QR, se registrarán las
              devoluciones en efectivo y se notificará a los pasajeros. Esta acción queda en la
              bitácora.
            </p>
            <label htmlFor="cancel-reason" className="text-danger-ink block text-sm font-bold">
              Motivo obligatorio de cancelación
            </label>
            <input
              ref={cancelReasonRef}
              id="cancel-reason"
              type="text"
              {...SHORT_REASON_INPUT_PROPS}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Condiciones climáticas adversas en el río"
              className="border-danger-ink/40 text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isPending}
                className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? "Cancelando…" : "Sí, cancelar y reembolsar"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={isPending}
                className="border-line-strong text-ink hover:bg-surface min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
              >
                No, volver
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <p
            role={feedback.ok ? "status" : "alert"}
            className={`mt-4 rounded-xl px-4 py-3 text-sm font-semibold print:hidden ${
              feedback.ok ? "bg-success-bg text-success-ink" : "bg-danger-bg text-danger-ink"
            }`}
          >
            {feedback.message}
          </p>
        )}
      </section>

      {/* Filtros */}
      <div
        role="group"
        aria-label="Filtrar pasajeros"
        className="flex flex-wrap gap-2 print:hidden"
      >
        {filterButtons.map((btn) => {
          const active = filter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(btn.id)}
              className={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-bold transition-colors ${
                active
                  ? "bg-brand text-white"
                  : "border-line-strong text-ink hover:bg-surface border bg-white"
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Tabla de pasajeros */}
      <section
        aria-label="Lista de pasajeros"
        className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs print:border-slate-300 print:shadow-none"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-line text-ink-muted bg-surface/60 border-b text-xs font-bold uppercase">
                <th className="px-4 py-3">Lugar</th>
                <th className="px-4 py-3">Pasajero</th>
                <th className="px-4 py-3">Tarifa</th>
                <th className="px-4 py-3">Forma de pago</th>
                {departure.vesselKind === "FERRY" && <th className="px-4 py-3">Vehículo</th>}
                <th className="px-4 py-3">Hora</th>
                <th className="px-4 py-3">Folio</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={departure.vesselKind === "FERRY" ? 8 : 7}
                    className="text-ink-muted px-4 py-8 text-center text-sm"
                  >
                    No hay pasajeros que coincidan con este filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isCash = item.isTicketOffice || item.paymentMethod === "CASH";
                  const folio = item.ticketCode ?? `ABD-${item.id.slice(0, 6).toUpperCase()}`;
                  return (
                    <tr
                      key={item.id}
                      className={item.status === "CANCELLED" ? "opacity-60" : undefined}
                    >
                      <td className="text-ink px-4 py-3 font-bold tabular-nums">
                        #{item.seatNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink font-semibold">{item.passengerName}</p>
                        {item.passengerPhoneMasked && (
                          <p className="text-ink-muted text-xs tabular-nums">
                            {item.passengerPhoneMasked}
                          </p>
                        )}
                      </td>
                      <td className="text-ink px-4 py-3 tabular-nums">
                        {CATEGORY_LABEL[item.fareCategory] ?? item.fareCategory} · $
                        {item.amountCharged}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isCash ? "bg-warning-bg text-warning-ink" : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {isCash ? "Efectivo (taquilla)" : "Saldo (QR)"}
                        </span>
                      </td>
                      {departure.vesselKind === "FERRY" && (
                        <td className="px-4 py-3">
                          {item.vehicleLabel ? (
                            <div className="flex items-center gap-2">
                              <VehicleIcon
                                typeName={item.vehicleTypeName ?? "Automóvil"}
                                color={item.vehicleColor}
                                variant="badge"
                                size="sm"
                              />
                              <span className="text-xs">
                                {item.vehiclePlate ? (
                                  <strong className="font-mono">{item.vehiclePlate}</strong>
                                ) : (
                                  <strong>Sin placas</strong>
                                )}{" "}
                                · {item.vehicleLabel}
                              </span>
                            </div>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                      )}
                      <td className="text-ink-muted px-4 py-3 tabular-nums">
                        {item.createdAt ? timeFormat.format(new Date(item.createdAt)) : "—"}
                      </td>
                      <td className="text-ink-muted px-4 py-3 font-mono text-xs">{folio}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            item.status === "BOARDED"
                              ? "bg-success-bg text-success-ink"
                              : item.status === "CANCELLED"
                                ? "bg-danger-bg text-danger-ink"
                                : "bg-warning-bg text-warning-ink"
                          }`}
                        >
                          {BOARDING_STATUS_LABEL[item.status]}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
