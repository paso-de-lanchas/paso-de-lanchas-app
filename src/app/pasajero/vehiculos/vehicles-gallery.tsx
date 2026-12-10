"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import type { ActiveVehicleType } from "@/application/vehicles/ports";
import { FormAlert } from "@/components/form-fields";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { vehicleKindFromTypeName } from "@/domain/vehicles/vehicle-appearance";
import { bodyStyleFor } from "@/domain/vehicles/vehicle-catalog";

import { type DeleteVehicleState, removeVehicleAction } from "./actions";
import { VehicleForm } from "./vehicle-form";

/** Datos planos de cada vehículo para pasarlos del servidor al cliente sin clases. */
export interface VehicleCardView {
  id: string;
  vehicleTypeName: string;
  brand: string;
  model: string;
  color: string;
  plate: string | null;
  formattedFare: string | null;
  hasPhoto?: boolean;
}

const INITIAL_DELETE_STATE: DeleteVehicleState = {};

function VehicleCard({ vehicle }: { vehicle: VehicleCardView }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const action = removeVehicleAction.bind(null, vehicle.id);
  const [deleteState, deleteAction, isDeleting] = useActionState(action, INITIAL_DELETE_STATE);

  const displayName = `${vehicle.brand} ${vehicle.model} · ${vehicle.color}`;

  return (
    <li className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-3.5 shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
      <div className="flex items-center gap-3">
        {vehicle.hasPhoto && !photoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/vehiculos/${vehicle.id}/foto`}
            alt={`Foto de ${displayName}`}
            onError={() => setPhotoFailed(true)}
            className="border-line size-12 shrink-0 rounded-xl border object-cover"
          />
        ) : (
          <VehicleIcon
            typeName={vehicle.vehicleTypeName}
            color={vehicle.color}
            bodyStyle={bodyStyleFor({
              kind: vehicleKindFromTypeName(vehicle.vehicleTypeName),
              brand: vehicle.brand,
              model: vehicle.model,
            })}
            variant="badge"
            size="md"
          />
        )}

        <div className="min-w-0 flex-1">
          <p className="text-ink truncate text-base leading-snug font-bold">{displayName}</p>
          <p className="text-ink-muted mt-0.5 text-[13px]">
            {vehicle.vehicleTypeName}
            {vehicle.plate ? (
              <>
                {" "}
                · placas <span className="text-ink font-mono font-bold">{vehicle.plate}</span>
              </>
            ) : (
              " · Sin placas"
            )}
          </p>
          {vehicle.formattedFare && (
            <p className="text-brand-accent mt-0.5 text-xs font-bold tabular-nums">
              Tarifa transbordador: {vehicle.formattedFare}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href={`/pasajero/vehiculos/${vehicle.id}`}
            aria-label={`Editar ${vehicle.brand} ${vehicle.model}`}
            className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-[10px] border bg-white outline-none focus-visible:ring-4"
          >
            <Pencil className="size-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            aria-label={`Eliminar ${vehicle.brand} ${vehicle.model}`}
            aria-expanded={confirmingDelete}
            onClick={() => setConfirmingDelete((open) => !open)}
            className="pressable border-line text-danger-ink hover:border-danger-ink/40 focus-visible:ring-danger-ink/30 flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-[10px] border bg-white outline-none focus-visible:ring-4"
          >
            <Trash2 className="size-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {confirmingDelete && (
        <form
          action={deleteAction}
          className="appear border-danger-ink/20 bg-danger-bg/60 flex flex-col gap-2.5 rounded-xl border p-3"
        >
          <p className="text-danger-ink text-xs leading-relaxed font-semibold">
            {vehicle.plate ? (
              <>
                ¿Eliminar el vehículo con placas <span className="font-mono">{vehicle.plate}</span>?
              </>
            ) : (
              <>
                ¿Eliminar {vehicle.brand} {vehicle.model}?
              </>
            )}{" "}
            Tus abordajes anteriores conservarán su historial.
          </p>
          <FormAlert message={deleteState.error} />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setConfirmingDelete(false)}
              className="pressable border-line text-ink flex min-h-11 flex-1 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-3 text-xs font-bold disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isDeleting}
              aria-busy={isDeleting}
              className="pressable bg-danger-ink flex min-h-11 flex-1 cursor-pointer touch-manipulation items-center justify-center rounded-xl px-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {isDeleting ? "Eliminando…" : "Sí, eliminar"}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

export function VehiclesGallery({
  vehicles,
  vehicleTypes,
}: {
  vehicles: VehicleCardView[];
  vehicleTypes: ActiveVehicleType[];
}) {
  const [isAdding, setIsAdding] = useState(false);

  if (isAdding) {
    return (
      <section aria-labelledby="add-vehicle-heading" className="flex flex-col gap-3">
        <h2 id="add-vehicle-heading" className="font-heading text-ink text-lg font-bold">
          Agregar vehículo
        </h2>
        <VehicleForm
          mode="create"
          vehicleTypes={vehicleTypes}
          onCancel={() => setIsAdding(false)}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="registered-vehicles-heading" className="flex flex-col gap-3">
      <p className="text-ink-muted text-sm leading-relaxed">
        Elige uno al mostrar tu QR para cruzar en el transbordador. La tarifa depende del tipo de
        vehículo.
      </p>

      <h2 id="registered-vehicles-heading" className="sr-only">
        Vehículos registrados ({vehicles.length})
      </h2>

      {vehicles.length === 0 ? (
        <div className="border-line flex flex-col items-center gap-2 rounded-2xl border bg-white p-6 text-center shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
          <VehicleIcon typeName="Automóvil" color={null} variant="badge" size="lg" />
          <p className="text-ink text-base font-bold">Aún no tienes vehículos registrados</p>
          <p className="text-ink-muted text-sm">
            Agrega tu auto, camioneta, motocicleta o bicicleta para cruzar en el transbordador.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {vehicles.map((vehicle) => (
            <VehicleCard key={vehicle.id} vehicle={vehicle} />
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setIsAdding(true)}
        className="pressable border-brand-accent text-brand-accent hover:bg-brand-accent/5 focus-visible:ring-brand-accent/40 flex min-h-[54px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-[14px] border-2 border-dashed bg-white px-4 text-[17px] font-bold outline-none focus-visible:ring-4"
      >
        <Plus className="size-5" aria-hidden="true" />
        Agregar vehículo
      </button>
    </section>
  );
}
