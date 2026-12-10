import type { Metadata } from "next";
import { Suspense } from "react";

import { createListCurrentFares } from "@/application/fares/list-current-fares";
import { createListFareHistory } from "@/application/fares/list-fare-history";
import { ScrollTable } from "@/components/ui/scroll-table";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { prisma } from "@/infrastructure/db/prisma";
import { prismaFareRepository } from "@/infrastructure/fares/prisma-fare-repository";
import { requireRole } from "@/lib/auth/require-role";

import { FareChangePanel, type FareOptionView } from "./fare-change-panel";

export const metadata: Metadata = { title: "Tarifas | Superadministrador" };

const passengerCategories = [
  { value: "GENERAL" as const, label: "General" },
  { value: "STUDENT" as const, label: "Estudiante" },
  { value: "INAPAM" as const, label: "INAPAM" },
];

const fareCategoryLabels: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

const vesselLabels = { BOAT: "Lancha", FERRY: "Transbordador" } as const;
const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dateTime = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});
const shortDate = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeZone: "America/Mexico_City",
});

async function FaresContent() {
  await requireRole("SUPERADMIN");
  const repository = prismaFareRepository(prisma);
  const now = new Date();
  const [currentFares, history, vehicleTypes] = await Promise.all([
    createListCurrentFares(repository)(now),
    createListFareHistory(repository)(),
    repository.listVehicleTypes(),
  ]);

  const current = (vesselKind: "BOAT" | "FERRY", category: string, vehicleTypeId?: number) =>
    currentFares.find(
      (fare) =>
        fare.vesselKind === vesselKind &&
        fare.category === category &&
        fare.vehicleTypeId === (vehicleTypeId ?? null),
    );

  const fareOptions: FareOptionView[] = [
    ...passengerCategories.map(({ value, label }) => {
      const f = current("BOAT", value);
      return {
        key: `BOAT:${value}`,
        label: `Lancha · ${label}`,
        vesselKind: "BOAT" as const,
        category: value,
        vehicleTypeId: null,
        currentAmountDecimal: f ? f.amount.toDecimalString() : null,
        currentAmountFormatted: f
          ? currency.format(Number(f.amount.toDecimalString()))
          : "Sin tarifa",
      };
    }),
    (() => {
      const f = current("FERRY", "PEDESTRIAN");
      return {
        key: "FERRY:PEDESTRIAN",
        label: "Transbordador · Peatón",
        vesselKind: "FERRY" as const,
        category: "PEDESTRIAN" as const,
        vehicleTypeId: null,
        currentAmountDecimal: f ? f.amount.toDecimalString() : null,
        currentAmountFormatted: f
          ? currency.format(Number(f.amount.toDecimalString()))
          : "Sin tarifa",
      };
    })(),
    ...vehicleTypes.map((vt) => {
      const f = current("FERRY", "VEHICLE", vt.id);
      return {
        key: `FERRY:VEHICLE:${vt.id}`,
        label: `Transbordador · ${vt.name}`,
        vesselKind: "FERRY" as const,
        category: "VEHICLE" as const,
        vehicleTypeId: vt.id,
        currentAmountDecimal: f ? f.amount.toDecimalString() : null,
        currentAmountFormatted: f
          ? currency.format(Number(f.amount.toDecimalString()))
          : "Sin tarifa",
      };
    }),
  ];

  const boatGeneral = current("BOAT", "GENERAL");

  return (
    <div className="space-y-6">
      <header>
        <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
          Gestión de tarifas
        </p>
        <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
          Tarifas
        </h1>
        <p className="text-ink-muted mt-0.5 max-w-3xl text-sm">
          Misma tarifa en ambos sentidos. Se cobra la tarifa vigente en el momento del abordaje; los
          cobros anteriores no cambian.
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Lancha */}
        <section
          aria-label="Tarifas vigentes de lancha"
          className="border-line flex flex-col gap-2 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-ink text-xl font-bold">Lancha</h2>
            {boatGeneral && (
              <span className="text-ink-muted text-xs">
                Desde {shortDate.format(boatGeneral.validFrom)}
              </span>
            )}
          </div>
          <div className="divide-line mt-1 divide-y">
            {passengerCategories.map(({ value, label }) => {
              const fare = current("BOAT", value);
              return (
                <div key={value} className="flex items-center justify-between py-3 text-sm">
                  <span className="text-ink font-medium">{label}</span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums">
                    {fare ? currency.format(Number(fare.amount.toDecimalString())) : "Sin tarifa"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Transbordador */}
        <section
          aria-label="Tarifas vigentes del transbordador"
          className="border-line flex flex-col gap-2 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-ink text-xl font-bold">Transbordador</h2>
            <span className="text-ink-muted text-xs">Peatón y vehículos</span>
          </div>
          <div className="divide-line mt-1 divide-y">
            {(() => {
              const fare = current("FERRY", "PEDESTRIAN");
              return (
                <div className="flex items-center justify-between py-3 text-sm">
                  <span className="text-ink font-medium">Peatón</span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums">
                    {fare ? currency.format(Number(fare.amount.toDecimalString())) : "Sin tarifa"}
                  </span>
                </div>
              );
            })()}
            {vehicleTypes.map((vt) => {
              const fare = current("FERRY", "VEHICLE", vt.id);
              return (
                <div key={vt.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="text-ink flex items-center gap-2 font-medium">
                    <VehicleIcon typeName={vt.name} size="sm" variant="badge" />
                    {vt.name}
                  </span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums">
                    {fare ? currency.format(Number(fare.amount.toDecimalString())) : "Sin tarifa"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Panel de cambio con confirmación antes/después */}
        <div className="lg:col-span-4">
          <FareChangePanel options={fareOptions} />
        </div>
      </div>

      {/* Historial de tarifas */}
      <section
        aria-labelledby="fare-history-heading"
        className="border-line space-y-3 rounded-2xl border bg-white p-5 shadow-xs"
      >
        <h2 className="font-heading text-ink text-xl font-bold" id="fare-history-heading">
          Historial de tarifas
        </h2>
        <ScrollTable label="Historial de tarifas">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-line bg-surface text-ink-muted border-b text-xs font-bold uppercase">
                <th className="px-3 py-2.5">Tarifa</th>
                <th className="px-3 py-2.5 text-right">Monto</th>
                <th className="px-3 py-2.5">Vigente desde</th>
                <th className="px-3 py-2.5">Hasta</th>
                <th className="px-3 py-2.5">Registró</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {history.map((fare) => {
                const isFuture = fare.validFrom.getTime() > now.getTime();
                const isActive = !isFuture && (fare.validTo === null || fare.validTo > now);
                return (
                  <tr key={fare.id} className="hover:bg-surface/40">
                    <td className="text-ink px-3 py-2.5 font-semibold">
                      {vesselLabels[fare.vesselKind]} ·{" "}
                      {fare.vehicleTypeName ?? fareCategoryLabels[fare.category]}
                    </td>
                    <td className="text-ink px-3 py-2.5 text-right font-bold tabular-nums">
                      {currency.format(Number(fare.amount.toDecimalString()))}
                    </td>
                    <td className="text-ink-muted px-3 py-2.5 tabular-nums">
                      {dateTime.format(fare.validFrom)}
                    </td>
                    <td className="px-3 py-2.5">
                      {fare.validTo ? (
                        <span className="text-ink-muted tabular-nums">
                          {dateTime.format(fare.validTo)}
                        </span>
                      ) : isFuture ? (
                        <span className="bg-warning-bg text-warning-ink inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold">
                          Programada
                        </span>
                      ) : isActive ? (
                        <span className="bg-success-bg text-success-ink inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold">
                          Vigente
                        </span>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="text-ink-muted px-3 py-2.5 text-xs">
                      {fare.createdByName ?? "—"}
                    </td>
                  </tr>
                );
              })}
              {history.length === 0 && (
                <tr>
                  <td className="text-ink-muted p-4 text-center" colSpan={5}>
                    Aún no hay tarifas registradas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollTable>
      </section>
    </div>
  );
}

export default function SuperadminFaresPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando tarifas…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-6 lg:grid-cols-3">
              <SkeletonCard lines={4} />
              <SkeletonCard lines={5} />
              <SkeletonCard lines={4} hasAction />
            </div>
            <SkeletonTable rows={5} cols={5} />
          </SkeletonRegion>
        }
      >
        <FaresContent />
      </Suspense>
    </main>
  );
}
