"use client";

import { CircleCheck, Ship } from "lucide-react";
import { useEffect, useState } from "react";

import type { PassengerBoardingView } from "@/application/boarding/boarding-queries";

const POLL_MS = 5_000;

const STATUS_LABELS: Record<PassengerBoardingView["departureStatus"], string> = {
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado, por salir",
  IN_TRANSIT: "En camino",
};

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

/** Aviso en el celular del pasajero cuando el admin escanea su QR (consulta cada 5 s, RF-051). */
export function BoardingNotice({ initial }: { initial: PassengerBoardingView | null }) {
  const [boarding, setBoarding] = useState(initial);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/pasajero/abordaje", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { boarding: PassengerBoardingView | null };
        if (active) setBoarding(body.boarding);
      } catch {
        // Sin internet: se conserva lo último que se mostró.
      }
    };
    const id = setInterval(refresh, POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  if (!boarding) return null;

  return (
    <section
      role="status"
      aria-label="Tu abordaje"
      className="border-success-ink/25 bg-success-bg text-success-ink rounded-2xl border-2 p-5 shadow-[0_2px_12px_rgb(30_77_46/0.10)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
          Ya abordaste
        </span>
        <span className="bg-success-ink/12 text-success-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
          {STATUS_LABELS[boarding.departureStatus]}
        </span>
      </div>

      <p className="font-heading mt-2 text-4xl leading-none font-bold tracking-[-0.02em] tabular-nums">
        Lugar {boarding.seatNumber}
      </p>

      <div className="border-success-ink/15 mt-3 flex flex-col gap-1 border-t pt-3">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <Ship className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {boarding.vesselName}: {boarding.originDockName} → {boarding.destinationDockName}
          </span>
        </p>
        <p className="text-success-ink/85 text-xs tabular-nums">
          {STATUS_LABELS[boarding.departureStatus]} · Pagaste{" "}
          {currency.format(boarding.amountCents / 100)}
          {boarding.vehiclePlate ? ` · Vehículo ${boarding.vehiclePlate}` : ""}
        </p>
      </div>
    </section>
  );
}
