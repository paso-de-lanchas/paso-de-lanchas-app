"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { QrScreen } from "@/app/pasajero/qr/qr-screen";
import {
  loadLastUserId,
  loadSnapshot,
  type Snapshot,
  type SnapshotData,
} from "@/lib/offline-storage";
import { getStoredQrMeta, type StoredQrMeta } from "@/lib/qr-storage";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dateTime = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});

interface Loaded {
  userId: string | null;
  balance: Snapshot<SnapshotData["balance"]> | null;
  movements: Snapshot<SnapshotData["wallet-history"]> | null;
  trips: Snapshot<SnapshotData["trips"]> | null;
  qrMeta: StoredQrMeta | null;
}

async function loadAll(): Promise<Loaded> {
  const userId = await loadLastUserId();
  if (!userId) return { userId: null, balance: null, movements: null, trips: null, qrMeta: null };
  const [balance, movements, trips, qrMeta] = await Promise.all([
    loadSnapshot(userId, "balance"),
    loadSnapshot(userId, "wallet-history"),
    loadSnapshot(userId, "trips"),
    getStoredQrMeta(userId),
  ]);
  return { userId, balance, movements, trips, qrMeta };
}

const signed = (cents: number) =>
  `${cents >= 0 ? "+" : "−"}${currency.format(Math.abs(cents) / 100)}`;
const savedLabel = (savedAt: number) => `Actualizado ${dateTime.format(new Date(savedAt))}`;

// Sin conexión se muestran solo los movimientos más recientes; el QR va primero porque es lo que
// el pasajero necesita en el muelle.
const MAX_OFFLINE_MOVEMENTS = 5;

const cardClass = "rounded-2xl border border-line bg-white p-4";

export function OfflineHome() {
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadAll().then((loaded) => {
      if (!cancelled) setData(loaded);
    });
    // RF-127: al volver la conexión, se recarga la URL original y vuelve la página real.
    const reload = () => window.location.reload();
    window.addEventListener("online", reload);
    return () => {
      cancelled = true;
      window.removeEventListener("online", reload);
    };
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 pb-8">
      <p
        role="status"
        className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900"
      >
        Sin conexión. Mostrando la última información guardada. Se actualizará sola al volver la
        conexión.
      </p>

      {data === null && <p className="text-ink-muted px-4 text-sm">Cargando…</p>}

      {data && !data.userId && (
        <div className={`${cardClass} mx-4 text-sm`}>
          Todavía no hay información guardada. Conéctate a internet e inicia sesión para verla sin
          conexión.{" "}
          <Link href="/login" className="text-brand font-bold underline">
            Iniciar sesión
          </Link>
        </div>
      )}

      {data?.userId && (
        <>
          {/* El QR calcula su código en el celular con el secreto guardado (issue #20); nombre,
              categoría, tarifa y vehículos salen de la caché `qr:meta:<usuario>`. */}
          <QrScreen
            userId={data.userId}
            passengerName={data.qrMeta?.fullName ?? ""}
            passengerCategory={data.qrMeta?.category ?? "GENERAL"}
            boatFareCents={data.qrMeta?.boatFareCents ?? null}
            ferryPedestrianFareCents={data.qrMeta?.ferryPedestrianFareCents ?? null}
            initialBoarding={null}
          />
          <section className="space-y-3 px-4">
            <h2 className="font-heading text-ink text-lg font-bold">Mi saldo</h2>
            {data.balance ? (
              <div className={cardClass}>
                <p className="text-ink-muted text-xs">Saldo disponible</p>
                <p className="font-heading text-ink mt-1 text-3xl font-bold">
                  {currency.format(data.balance.data.balanceCents / 100)}
                </p>
                <p className="text-ink-muted mt-2 text-xs">{savedLabel(data.balance.savedAt)}</p>
              </div>
            ) : (
              <p className="text-ink-muted text-sm">
                Abre «Mi saldo» con conexión para verlo aquí.
              </p>
            )}
          </section>

          <section className="space-y-3 px-4">
            <h2 className="font-heading text-ink text-lg font-bold">Movimientos</h2>
            {data.movements && data.movements.data.items.length > 0 ? (
              <>
                <ol className="space-y-2">
                  {data.movements.data.items.slice(0, MAX_OFFLINE_MOVEMENTS).map((item) => (
                    <li key={item.id} className={`${cardClass} flex justify-between gap-3`}>
                      <span className="min-w-0 text-sm">
                        <span className="text-ink block font-bold">{item.typeLabel}</span>
                        <span className="text-ink-muted block text-xs">
                          {dateTime.format(new Date(item.createdAtIso))}
                        </span>
                        <span className="text-ink-muted block text-xs">
                          {item.reason ?? "Sin concepto"} · Muelle:{" "}
                          {item.dockName ?? "No registrado"}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-sm font-bold ${item.amountCents >= 0 ? "text-emerald-700" : "text-rose-700"}`}
                      >
                        {signed(item.amountCents)}
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="text-ink-muted text-xs">{savedLabel(data.movements.savedAt)}</p>
              </>
            ) : (
              <p className="text-ink-muted text-sm">No hay movimientos guardados.</p>
            )}
          </section>

          <section className="space-y-3 px-4">
            <h2 className="font-heading text-ink text-lg font-bold">Mis viajes</h2>
            {data.trips && data.trips.data.items.length > 0 ? (
              <>
                <ul className="space-y-2">
                  {data.trips.data.items.map((trip) => (
                    <li key={trip.id} className={`${cardClass} flex justify-between gap-3 text-sm`}>
                      <span className="min-w-0">
                        <span className="text-ink block font-bold">
                          {trip.route} · {trip.statusLabel}
                        </span>
                        <span className="text-ink-muted block text-xs">
                          {trip.vesselLabel} · Lugar #{trip.seatNumber}
                          {trip.vehiclePlate ? ` · Placas ${trip.vehiclePlate}` : ""}
                        </span>
                        <span className="text-ink-muted block text-xs">
                          {dateTime.format(new Date(trip.createdAtIso))}
                        </span>
                      </span>
                      <span className="text-brand shrink-0 font-mono font-bold">
                        {trip.formattedAmount}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-ink-muted text-xs">{savedLabel(data.trips.savedAt)}</p>
              </>
            ) : (
              <p className="text-ink-muted text-sm">No hay viajes guardados.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
