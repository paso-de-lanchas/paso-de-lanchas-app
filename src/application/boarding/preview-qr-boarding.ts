import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { systemClock, type AuditLogger, type Clock } from "@/application/shared/ports";
import { isDiscountActive, type DiscountType } from "@/domain/account/discount";
import {
  assertSeatsAvailable,
  assertVehicleSpace,
  BoardingError,
  MAX_QR_TICKETS,
  qrRejectMessage,
  remainingQrTickets,
} from "@/domain/boarding/boarding";
import { resolveDiscountForBoarding } from "@/domain/boarding/discount-eligibility";
import { maxQrTicketsWithOverflow } from "@/domain/boarding/overflow-tickets";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import { createFareStrategy } from "@/domain/fares/fare-strategy-factory";
import type { VehicleSpace as VehicleSpaceKind } from "@/domain/fleet/vehicle-space";
import { parseQrPayload } from "@/domain/qr/qr-payload";

import type { BoardingActor } from "./board-with-qr";
import type { BoardingPreviewStore, BoardingVehicle, QrScanVerifier } from "./ports";

export const previewQrBoardingSchema = z
  .object({
    qr: z.string().trim().min(1, "Escanea el QR del pasajero.").max(200, "El QR no es válido."),
    vesselKind: z.enum(["BOAT", "FERRY"]).optional(),
    mode: z.enum(["PEDESTRIAN", "VEHICLE"]).default("PEDESTRIAN"),
    vehicleId: z.string().uuid("Elige un vehículo válido.").optional(),
  })
  .refine((data) => data.mode === "VEHICLE" || data.vehicleId === undefined, {
    message: "Solo se elige vehículo al abordar con vehículo.",
    path: ["vehicleId"],
  });

export interface QrBoardingPreview {
  qr: string;
  vesselKind: VesselKind;
  mode: "PEDESTRIAN" | "VEHICLE";
  vehicleId: string | null;
  passengerName: string;
  balanceCents: number;
  departure: {
    id: string;
    vesselName: string;
    destinationDockName: string;
    availableSeats: number;
    passengerCapacity: number;
    occupiedSeats: number;
  };
  /** Siguiente lancha en fila con llegada confirmada y lugares disponibles (solo Lancha). */
  nextDeparture: {
    id: string;
    vesselName: string;
    vesselCode: string;
    availableSeats: number;
  } | null;
  holderFare: {
    category: FareCategory;
    amountCents: number;
  };
  companionFare: {
    category: FareCategory;
    amountCents: number;
  };
  /** true si el titular tiene un descuento aprobado y vigente en la app. */
  hasAppDiscount: boolean;
  appDiscountType: DiscountType | null;
  /** true si el titular ya tiene un abordaje con descuento en un viaje en curso. */
  discountAlreadyInUse: boolean;
  /** Tarifas con descuento vigentes en Lancha (centavos) para recalcular si muestra credencial física. */
  physicalCredentialFares: {
    STUDENT: number | null;
    INAPAM: number | null;
  };
  vehicle: {
    id: string;
    plate: string | null;
    vehicleTypeName: string;
    vehicleSpace: VehicleSpaceKind;
    color: string | null;
  } | null;
  /** true si el pasajero ya tiene su lugar en el transbordador y aborda un vehículo extra. */
  extraVehicle: boolean;
  /** Boletos activos que el pasajero ya tiene en esta salida. */
  existingTickets: {
    count: number;
    seats: number[];
    hasOwnSeat: boolean;
    remaining: number;
  } | null;
  maxTickets: number;
}

export interface PreviewQrBoardingDeps<Tx> {
  verifier: QrScanVerifier;
  store: BoardingPreviewStore<Tx>;
  auditLogger: AuditLogger;
  clock?: Clock;
}

const inThisVessel = (kind: VesselKind) =>
  kind === "FERRY" ? "en este transbordador" : "en esta lancha";

const vehicleOption = (v: BoardingVehicle) => ({
  id: v.id,
  plate: v.plate,
  color: v.color ?? null,
  description: v.description,
  vehicleTypeName: v.vehicleTypeName,
});

/**
 * Vista previa del escaneo de QR: verifica el código y consulta salida, saldo y tarifas
 * SIN cobrar ni escribir nada en la base de datos. Permite al admin elegir 1–5 boletos
 * y, si aplica, marcar credencial física antes de confirmar el cobro.
 */
export function createPreviewQrBoarding<Tx>(deps: PreviewQrBoardingDeps<Tx>) {
  const clock = deps.clock ?? systemClock;

  return async function previewQrBoarding(
    rawInput: unknown,
    actor: BoardingActor,
  ): Promise<QrBoardingPreview> {
    const dockId = actor.dockId;
    if (!dockId) {
      throw new BoardingError(
        "NO_DOCK_ASSIGNED",
        "Tu cuenta no tiene un muelle asignado; pide al superadministrador que te asigne uno.",
      );
    }
    const deviceId = actor.deviceId;
    if (!deviceId) {
      throw new BoardingError(
        "AUTHORIZED_DEVICE_REQUIRED",
        "Escanea desde una computadora autorizada del muelle.",
      );
    }

    const input = parseInput<
      "qr" | "vesselKind" | "mode" | "vehicleId",
      typeof previewQrBoardingSchema
    >(previewQrBoardingSchema, rawInput);

    const scanned = await deps.verifier.verify(input.qr);
    if (!scanned.valid) {
      await deps.auditLogger.log({
        userId: actor.adminId,
        deviceId,
        action: "BOARDING_QR_REJECTED",
        entity: "boardings",
        details: { dockId, reason: scanned.reason },
      });
      throw new BoardingError("QR_REJECTED", qrRejectMessage(scanned.reason), {
        reason: scanned.reason,
      });
    }

    const qrVehicleId = scanned.vehicleId ?? parseQrPayload(input.qr)?.vehicleId;
    const effectiveMode = qrVehicleId ? "VEHICLE" : input.mode;
    const effectiveVehicleId = qrVehicleId ?? input.vehicleId;

    try {
      return await deps.store.run(async (tx) => {
        const at = clock.now();

        const departure = deps.store.findBoardingDeparture
          ? await deps.store.findBoardingDeparture(tx, dockId, input.vesselKind)
          : await deps.store.lockBoardingDeparture(tx, dockId, input.vesselKind);

        if (!departure) {
          const kindLabel =
            input.vesselKind === "FERRY"
              ? "ningún transbordador"
              : input.vesselKind === "BOAT"
                ? "ninguna lancha"
                : "ninguna embarcación";
          throw new BoardingError(
            "NO_DEPARTURE_BOARDING",
            `No hay ${kindLabel} abordando en este muelle.`,
          );
        }
        assertSeatsAvailable(departure, 1);

        const passenger = await deps.store.findPassenger(tx, scanned.userId);
        if (!passenger || !passenger.active) {
          throw new BoardingError(
            "PASSENGER_NOT_ACTIVE",
            "La cuenta del pasajero está bloqueada o inactiva.",
          );
        }

        const existing = await deps.store.getPassengerDepartureBoardings(
          tx,
          departure.id,
          passenger.id,
          { lock: false },
        );
        const remainingForDeparture = remainingQrTickets(existing.activeTickets);
        const vesselRef = inThisVessel(departure.vesselKind);
        if (remainingForDeparture === 0) {
          throw new BoardingError(
            "TICKET_LIMIT_REACHED",
            `El pasajero ya tiene ${MAX_QR_TICKETS} boletos ${vesselRef} (el máximo por QR).`,
            {
              passengerName: passenger.fullName,
              activeTickets: existing.activeTickets,
              maxTickets: MAX_QR_TICKETS,
            },
          );
        }
        const existingTickets: QrBoardingPreview["existingTickets"] =
          existing.activeTickets > 0
            ? {
                count: existing.activeTickets,
                seats: existing.seats,
                hasOwnSeat: existing.hasOwnSeat,
                remaining: remainingForDeparture,
              }
            : null;

        if (
          deps.store.hasUsedQrCode &&
          (await deps.store.hasUsedQrCode(tx, scanned.credentialId, scanned.timeStep))
        ) {
          throw new BoardingError("QR_REJECTED", qrRejectMessage("ALREADY_USED"), {
            reason: "ALREADY_USED",
          });
        }

        let vehicle: BoardingVehicle | null = null;
        if (effectiveMode === "VEHICLE") {
          if (departure.vesselKind !== "FERRY") {
            throw new BoardingError(
              "VEHICLE_NOT_ALLOWED_ON_BOAT",
              "Este QR trae un vehículo. Cambia a Transbordador o pide al pasajero su QR de peatón.",
            );
          }
          const vehicles = await deps.store.listPassengerVehicles(tx, passenger.id);
          const boardedVehicleIds = await deps.store.listBoardedVehicleIds(tx, departure.id);
          const boardedSet = new Set(boardedVehicleIds);
          if (effectiveVehicleId) {
            vehicle = vehicles.find((v) => v.id === effectiveVehicleId) ?? null;
            if (!vehicle) {
              throw new BoardingError(
                "VEHICLE_NOT_FOUND",
                "El vehículo del QR no pertenece al pasajero o ya no está activo.",
              );
            }
            if (boardedSet.has(vehicle.id)) {
              throw new BoardingError(
                "VEHICLE_ALREADY_BOARDED",
                "Ese vehículo ya va en este transbordador.",
                { vehicleId: vehicle.id },
              );
            }
          } else {
            if (vehicles.length === 0) {
              throw new BoardingError(
                "VEHICLE_NOT_FOUND",
                `${passenger.fullName} no tiene vehículos registrados en su cuenta.`,
              );
            }
            const availableVehicles = vehicles.filter((v) => !boardedSet.has(v.id));
            if (availableVehicles.length === 0) {
              throw new BoardingError(
                "VEHICLE_ALREADY_BOARDED",
                `Todos los vehículos de ${passenger.fullName} ya van en este transbordador.`,
                { passengerName: passenger.fullName },
              );
            }
            throw new BoardingError(
              "VEHICLE_CHOICE_REQUIRED",
              `Elige con qué vehículo cruza ${passenger.fullName}.`,
              {
                passengerName: passenger.fullName,
                vehicles: availableVehicles.map(vehicleOption),
              },
            );
          }
          assertVehicleSpace(
            await deps.store.getVehicleSpace(tx, departure.id, vehicle.vehicleSpace),
            vehicle.vehicleSpace,
          );
        }

        const balance = await deps.store.getBalance(tx, passenger.id);
        if (!balance) {
          throw new BoardingError("PASSENGER_NOT_ACTIVE", "El pasajero no tiene monedero.");
        }

        const allCompanions = existingTickets?.hasOwnSeat === true;
        const extraVehicle = allCompanions && vehicle !== null;
        const hasAppDiscount =
          passenger.discount !== null && isDiscountActive(passenger.discount, at);
        const hasActiveDiscounted =
          !allCompanions && departure.vesselKind === "BOAT"
            ? await deps.store.hasActiveDiscountedBoarding(tx, passenger.id, { lock: false })
            : false;

        const discountResolution = allCompanions
          ? { effectiveDiscount: null, discountAlreadyInUse: false }
          : resolveDiscountForBoarding({
              discount: passenger.discount,
              hasActiveDiscountedBoarding: hasActiveDiscounted,
              vesselKind: departure.vesselKind,
              at,
            });

        const fares = await deps.store.listFares(tx, departure.vesselKind, at);
        const strategy = createFareStrategy(departure.vesselKind);

        const companionFare = strategy.resolve({ vehicleTypeId: null, discount: null }, fares, at);
        const holderFare = extraVehicle
          ? strategy.resolve({ vehicleTypeId: vehicle!.vehicleTypeId, discount: null }, fares, at)
          : allCompanions
            ? companionFare
            : strategy.resolve(
                {
                  vehicleTypeId: vehicle?.vehicleTypeId ?? null,
                  discount: discountResolution.effectiveDiscount,
                },
                fares,
                at,
              );

        const physicalCredentialFares: { STUDENT: number | null; INAPAM: number | null } = {
          STUDENT: null,
          INAPAM: null,
        };
        if (departure.vesselKind === "BOAT" && !hasAppDiscount && !allCompanions) {
          const validUntil = new Date(at.getTime() + 48 * 60 * 60 * 1000);
          for (const kind of ["STUDENT", "INAPAM"] as const) {
            try {
              const resolved = strategy.resolve(
                {
                  vehicleTypeId: null,
                  discount: { type: kind, status: "APPROVED", validUntil },
                },
                fares,
                at,
              );
              physicalCredentialFares[kind] = resolved.amount.cents;
            } catch {
              physicalCredentialFares[kind] = null;
            }
          }
        }

        const availableSeats = Math.max(0, departure.passengerCapacity - departure.occupiedSeats);

        let nextDeparture: QrBoardingPreview["nextDeparture"] = null;
        if (departure.vesselKind === "BOAT" && deps.store.findNextConfirmedBoatDeparture) {
          const queued = await deps.store.findNextConfirmedBoatDeparture(tx, dockId);
          if (queued && queued.status === "QUEUED" && queued.arrivalConfirmedAt !== null) {
            const nextRawAvailable = Math.max(0, queued.passengerCapacity - queued.occupiedSeats);
            const nextExisting = await deps.store.getPassengerDepartureBoardings(
              tx,
              queued.id,
              passenger.id,
              { lock: false },
            );
            const nextAvailable = Math.min(
              nextRawAvailable,
              remainingQrTickets(nextExisting.activeTickets),
            );
            if (nextAvailable > 0) {
              nextDeparture = {
                id: queued.id,
                vesselName: queued.vesselName,
                vesselCode: queued.vesselCode,
                availableSeats: nextAvailable,
              };
            }
          }
        }

        const maxTickets = Math.min(
          remainingForDeparture,
          maxQrTicketsWithOverflow({
            currentAvailable: availableSeats,
            next: nextDeparture ? { available: nextDeparture.availableSeats } : null,
          }),
        );

        return {
          qr: input.qr,
          vesselKind: departure.vesselKind,
          mode: effectiveMode,
          vehicleId: vehicle?.id ?? null,
          passengerName: passenger.fullName,
          balanceCents: balance.cents,
          departure: {
            id: departure.id,
            vesselName: departure.vesselName,
            destinationDockName: departure.destinationDockName,
            availableSeats,
            passengerCapacity: departure.passengerCapacity,
            occupiedSeats: departure.occupiedSeats,
          },
          nextDeparture,
          holderFare: {
            category: holderFare.category,
            amountCents: holderFare.amount.cents,
          },
          companionFare: {
            category: companionFare.category,
            amountCents: companionFare.amount.cents,
          },
          hasAppDiscount,
          appDiscountType: hasAppDiscount && passenger.discount ? passenger.discount.type : null,
          discountAlreadyInUse: hasActiveDiscounted,
          physicalCredentialFares,
          vehicle: vehicle
            ? {
                id: vehicle.id,
                plate: vehicle.plate,
                vehicleTypeName: vehicle.vehicleTypeName,
                vehicleSpace: vehicle.vehicleSpace,
                color: vehicle.color ?? null,
              }
            : null,
          extraVehicle,
          existingTickets,
          maxTickets,
        };
      });
    } catch (error) {
      if (
        error instanceof BoardingError &&
        error.code === "QR_REJECTED" &&
        error.details.reason === "ALREADY_USED"
      ) {
        await deps.auditLogger.log({
          userId: actor.adminId,
          deviceId,
          action: "BOARDING_QR_REJECTED",
          entity: "boardings",
          details: { dockId, reason: "ALREADY_USED" },
        });
      }
      throw error;
    }
  };
}
