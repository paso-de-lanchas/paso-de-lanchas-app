import { z } from "zod";

import { parseInput } from "@/application/shared/input-error";
import { systemClock, type AuditLogger, type Clock } from "@/application/shared/ports";
import { retryConcurrentUpdate } from "@/application/wallet/retry-concurrent-update";
import {
  assertEnoughBalance,
  assertSeatsAvailable,
  assertVehicleSpace,
  BoardingError,
  isFullAfterBoarding,
  MAX_QR_TICKETS,
  nextSeatNumber,
} from "@/domain/boarding/boarding";
import {
  resolveDiscountForBoarding,
  resolvePhysicalCredentialDiscount,
} from "@/domain/boarding/discount-eligibility";
import type { FareCategory } from "@/domain/fares/fare";
import { createFareStrategy } from "@/domain/fares/fare-strategy-factory";
import { isDiscountActive, type DiscountType } from "@/domain/account/discount";
import { parseQrPayload } from "@/domain/qr/qr-payload";

import type {
  BoardingStore,
  BoardingVehicle,
  CompanionBoardingData,
  QrScanVerifier,
  TicketCodeGenerator,
} from "./ports";

/** Lo que llega de la pantalla del admin (el lector "escribe" el QR en un campo). */
export const boardWithQrSchema = z
  .object({
    qr: z.string().trim().min(1, "Escanea el QR del pasajero.").max(200, "El QR no es válido."),
    vesselKind: z.enum(["BOAT", "FERRY"]).optional(),
    mode: z.enum(["PEDESTRIAN", "VEHICLE"]).default("PEDESTRIAN"),
    vehicleId: z.string().uuid("Elige un vehículo válido.").optional(),
    ticketCount: z
      .number()
      .int("La cantidad de boletos debe ser un número entero.")
      .min(1, "Debe ser al menos 1 boleto.")
      .max(MAX_QR_TICKETS, `Máximo ${MAX_QR_TICKETS} boletos por QR.`)
      .default(1),
    physicalCredential: z.enum(["STUDENT", "INAPAM"]).optional(),
  })
  .refine((data) => data.mode === "VEHICLE" || data.vehicleId === undefined, {
    message: "Solo se elige vehículo al abordar con vehículo.",
    path: ["vehicleId"],
  });

/** Quién escanea: siempre sale de la sesión del servidor, nunca del formulario. */
export interface BoardingActor {
  adminId: string;
  dockId: string | null;
  deviceId: string | null;
}

export interface CompanionTicketConfirmation {
  seatNumber: number;
  ticketCode: string;
  amountCents: number;
}

export interface BoardingConfirmation {
  boardingId: string;
  saleId: string;
  passengerName: string;
  vesselName: string;
  destinationDockName: string;
  seatNumber: number;
  seats: number[];
  ticketCount: number;
  fareCategory: FareCategory;
  amountCents: number;
  totalCents: number;
  balanceAfterCents: number;
  /** Si se cobró con descuento, para que el admin revise la credencial (RF-050). */
  discountType: DiscountType | null;
  /** true si tenía descuento vigente (o pidió credencial física) pero ya estaba en uso en otro viaje en curso. */
  discountAlreadyInUse: boolean;
  /** Si el descuento del titular se otorgó por credencial física mostrada en taquilla. */
  physicalCredential: DiscountType | null;
  companionTickets: CompanionTicketConfirmation[];
  vehicle: { plate: string | null; vehicleTypeName: string; color?: string | null } | null;
  departureClosed: boolean;
}

export interface BoardWithQrDeps<Tx> {
  verifier: QrScanVerifier;
  store: BoardingStore<Tx>;
  auditLogger: AuditLogger;
  ticketCodes?: TicketCodeGenerator;
  clock?: Clock;
}

const vehicleOption = (v: BoardingVehicle) => ({
  id: v.id,
  plate: v.plate,
  color: v.color ?? null,
  description: v.description,
  vehicleTypeName: v.vehicleTypeName,
});

/**
 * Escanear el QR: cobro y lugar en UNA sola transacción (RF-043 a RF-052).
 * El QR se verifica antes (rápido y sin bloquear); dentro de la transacción se bloquea la
 * salida, se revisa el cupo, se calcula la tarifa, se cobra y se crea el abordaje.
 * Si cualquier paso falla, no se aplica ninguno.
 */
export function createBoardWithQr<Tx>(deps: BoardWithQrDeps<Tx>) {
  const clock = deps.clock ?? systemClock;

  return async function boardWithQr(
    rawInput: unknown,
    actor: BoardingActor,
  ): Promise<BoardingConfirmation> {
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
      "qr" | "vesselKind" | "mode" | "vehicleId" | "ticketCount" | "physicalCredential",
      typeof boardWithQrSchema
    >(boardWithQrSchema, rawInput);

    const scanned = await deps.verifier.verify(input.qr);
    if (!scanned) {
      await deps.auditLogger.log({
        userId: actor.adminId,
        deviceId,
        action: "BOARDING_QR_REJECTED",
        entity: "boardings",
        details: { dockId, reason: "INVALID_QR" },
      });
      throw new BoardingError(
        "QR_REJECTED",
        "QR no válido o vencido. Pide al pasajero que abra su QR de nuevo.",
      );
    }

    const qrVehicleId = scanned.vehicleId ?? parseQrPayload(input.qr)?.vehicleId;
    const effectiveMode = qrVehicleId ? "VEHICLE" : input.mode;
    const effectiveVehicleId = qrVehicleId ?? input.vehicleId;

    // Reintento solo si el saldo cambió al mismo tiempo (bloqueo optimista del monedero):
    // la transacción completa se repite desde cero, así que nunca hay cobro doble.
    return retryConcurrentUpdate(() =>
      deps.store.run(async (tx) => {
        const at = clock.now();

        const departure = await deps.store.lockBoardingDeparture(tx, dockId, input.vesselKind);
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
        assertSeatsAvailable(departure, input.ticketCount);

        const passenger = await deps.store.findPassenger(tx, scanned.userId);
        if (!passenger || !passenger.active) {
          throw new BoardingError("PASSENGER_NOT_ACTIVE", "La cuenta del pasajero no está activa.");
        }

        if (await deps.store.hasActiveBoarding(tx, departure.id, passenger.id)) {
          throw new BoardingError(
            "ALREADY_BOARDED",
            `${passenger.fullName} ya abordó esta embarcación.`,
            { passengerName: passenger.fullName },
          );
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
          if (effectiveVehicleId) {
            vehicle = vehicles.find((v) => v.id === effectiveVehicleId) ?? null;
            if (!vehicle) {
              throw new BoardingError(
                "VEHICLE_NOT_FOUND",
                "Este vehículo no está registrado a nombre del pasajero.",
              );
            }
          } else {
            if (vehicles.length === 0) {
              throw new BoardingError(
                "VEHICLE_NOT_FOUND",
                `${passenger.fullName} no tiene vehículos registrados en su cuenta.`,
              );
            }
            throw new BoardingError(
              "VEHICLE_CHOICE_REQUIRED",
              `Elige con qué vehículo cruza ${passenger.fullName}.`,
              { passengerName: passenger.fullName, vehicles: vehicles.map(vehicleOption) },
            );
          }
          assertVehicleSpace(
            await deps.store.getVehicleSpace(tx, departure.id, vehicle.vehicleSpace),
            vehicle.vehicleSpace,
          );
        }

        const appDiscountActive =
          passenger.discount !== null && isDiscountActive(passenger.discount, at);

        if (input.physicalCredential && departure.vesselKind !== "BOAT") {
          throw new BoardingError(
            "PHYSICAL_CREDENTIAL_NOT_ALLOWED",
            "El descuento por credencial en taquilla solo aplica en Lancha.",
          );
        }

        const hasActiveDiscounted =
          departure.vesselKind === "BOAT" &&
          (appDiscountActive || input.physicalCredential !== undefined)
            ? await deps.store.hasActiveDiscountedBoarding(tx, passenger.id)
            : false;

        const appDiscountResolution = resolveDiscountForBoarding({
          discount: passenger.discount,
          hasActiveDiscountedBoarding: hasActiveDiscounted,
          vesselKind: departure.vesselKind,
          at,
        });

        const physicalResolution = resolvePhysicalCredentialDiscount({
          requested: input.physicalCredential ?? null,
          appDiscountActive,
          vesselKind: departure.vesselKind,
          hasActiveDiscountedBoarding: hasActiveDiscounted,
          at,
        });

        const effectiveDiscount =
          appDiscountResolution.effectiveDiscount ?? physicalResolution.discount;
        const discountAlreadyInUse =
          appDiscountResolution.discountAlreadyInUse || physicalResolution.discountAlreadyInUse;
        const appliedPhysicalCredential: DiscountType | null =
          !appDiscountActive && physicalResolution.discount !== null
            ? (input.physicalCredential ?? null)
            : null;

        const fares = await deps.store.listFares(tx, departure.vesselKind, at);
        const strategy = createFareStrategy(departure.vesselKind);

        const holderFare = strategy.resolve(
          {
            vehicleTypeId: vehicle?.vehicleTypeId ?? null,
            discount: effectiveDiscount,
          },
          fares,
          at,
        );

        const companionCount = input.ticketCount - 1;
        const companionFare =
          companionCount > 0
            ? strategy.resolve({ vehicleTypeId: null, discount: null }, fares, at)
            : null;

        const total = companionFare
          ? holderFare.amount.add(companionFare.amount.multiply(companionCount))
          : holderFare.amount;

        const balance = await deps.store.getBalance(tx, passenger.id);
        if (!balance) {
          throw new BoardingError("PASSENGER_NOT_ACTIVE", "El pasajero no tiene monedero.");
        }
        assertEnoughBalance(balance, total);

        const seatNumber = nextSeatNumber(departure.highestSeat);
        const seats = Array.from({ length: input.ticketCount }, (_, idx) => seatNumber + idx);
        const companions: CompanionBoardingData[] = [];
        if (companionFare && companionCount > 0) {
          if (!deps.ticketCodes) {
            throw new Error("TicketCodeGenerator es requerido para boletos de acompañantes.");
          }
          for (let i = 1; i < input.ticketCount; i += 1) {
            companions.push({
              seatNumber: seatNumber + i,
              fareId: companionFare.fareId,
              fareCategory: companionFare.category,
              amount: companionFare.amount,
              ticketCode: deps.ticketCodes.generate(),
            });
          }
        }

        const created = await deps.store.createBoarding(
          tx,
          {
            departureId: departure.id,
            passengerId: passenger.id,
            vehicleId: vehicle?.id ?? null,
            seatNumber,
            fareId: holderFare.fareId,
            fareCategory: holderFare.category,
            amount: holderFare.amount,
            companions,
            totalAmount: total,
            qrCredentialId: scanned.credentialId,
            qrTimeStep: scanned.timeStep,
            registeredById: actor.adminId,
            deviceId,
            at,
          },
          {
            userId: actor.adminId,
            action: "BOARDING_QR",
            details: {
              departureId: departure.id,
              passengerId: passenger.id,
              seatNumber,
              seatNumbers: seats,
              ticketCount: input.ticketCount,
              fareId: holderFare.fareId,
              fareCategory: holderFare.category,
              amountCents: holderFare.amount.cents,
              totalCents: total.cents,
              discountAlreadyInUse,
              physicalCredential: appliedPhysicalCredential,
              vehicleId: vehicle?.id ?? null,
              dockId,
              deviceId,
            },
          },
        );

        const occupied = await deps.store.occupySeat(tx, {
          departureId: departure.id,
          vehicleSpace: vehicle?.vehicleSpace ?? null,
          seats: input.ticketCount,
          closeWhenFull: isFullAfterBoarding(departure, input.ticketCount),
          at,
        });

        const discountType =
          holderFare.category === "STUDENT" || holderFare.category === "INAPAM"
            ? holderFare.category
            : null;

        return {
          boardingId: created.boardingId,
          saleId: created.saleId,
          passengerName: passenger.fullName,
          vesselName: departure.vesselName,
          destinationDockName: departure.destinationDockName,
          seatNumber,
          seats,
          ticketCount: input.ticketCount,
          fareCategory: holderFare.category,
          amountCents: holderFare.amount.cents,
          totalCents: total.cents,
          balanceAfterCents: created.balanceAfter.cents,
          discountType,
          discountAlreadyInUse,
          physicalCredential: appliedPhysicalCredential,
          companionTickets: companions.map((c) => ({
            seatNumber: c.seatNumber,
            ticketCode: c.ticketCode,
            amountCents: c.amount.cents,
          })),
          vehicle: vehicle
            ? {
                plate: vehicle.plate,
                vehicleTypeName: vehicle.vehicleTypeName,
                color: vehicle.color ?? null,
              }
            : null,
          departureClosed: occupied.departureClosed,
        };
      }),
    );
  };
}
