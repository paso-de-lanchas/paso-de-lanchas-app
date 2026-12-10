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
  lowestFreeSeats,
  MAX_QR_TICKETS,
  qrRejectMessage,
  remainingQrTickets,
} from "@/domain/boarding/boarding";
import {
  resolveDiscountForBoarding,
  resolvePhysicalCredentialDiscount,
} from "@/domain/boarding/discount-eligibility";
import { splitTicketsAcrossDepartures } from "@/domain/boarding/overflow-tickets";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import { createFareStrategy } from "@/domain/fares/fare-strategy-factory";
import { isDiscountActive, type DiscountType } from "@/domain/account/discount";
import { parseQrPayload } from "@/domain/qr/qr-payload";
import { Money } from "@/domain/shared/money";

import type {
  BoardingStore,
  BoardingVehicle,
  CompanionBoardingData,
  LockedNextDeparture,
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

export interface ReservedBoardingConfirmation {
  departureId: string;
  vesselName: string;
  vesselCode: string;
  seats: number[];
  ticketCodes: string[];
  totalCents: number;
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
  /** Boletos excedentes apartados en la siguiente lancha en fila confirmada (solo Lancha). */
  reserved: ReservedBoardingConfirmation | null;
  vehicle: { plate: string | null; vehicleTypeName: string; color?: string | null } | null;
  /** true si es un vehículo extra del pasajero que ya tenía su lugar en este transbordador. */
  extraVehicle: boolean;
  departureClosed: boolean;
}

export interface BoardWithQrDeps<Tx> {
  verifier: QrScanVerifier;
  store: BoardingStore<Tx>;
  auditLogger: AuditLogger;
  ticketCodes?: TicketCodeGenerator;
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

    // Reintento solo si el saldo cambió al mismo tiempo (bloqueo optimista del monedero):
    // la transacción completa se repite desde cero, así que nunca hay cobro doble.
    try {
      return await retryConcurrentUpdate(() =>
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
          const currentAvailable = departure.passengerCapacity - departure.occupiedSeats;
          let nextDeparture: LockedNextDeparture | null = null;
          const wantsOverflow =
            departure.vesselKind === "BOAT" &&
            departure.status === "BOARDING" &&
            currentAvailable > 0 &&
            input.ticketCount > currentAvailable;

          if (wantsOverflow) {
            // Bloquea la siguiente lancha antes de bloquear al pasajero para mantener el orden
            // determinista de bloqueos (muelle → salida actual → siguiente salida → pasajero).
            if (deps.store.lockNextConfirmedBoatDeparture) {
              const candidate = await deps.store.lockNextConfirmedBoatDeparture(tx, dockId);
              if (
                candidate &&
                candidate.status === "QUEUED" &&
                candidate.vesselKind === "BOAT" &&
                candidate.arrivalConfirmedAt !== null
              ) {
                nextDeparture = candidate;
              }
            }
          } else {
            assertSeatsAvailable(departure, input.ticketCount);
          }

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
            { lock: true },
          );
          const remaining = remainingQrTickets(existing.activeTickets);
          const vesselRef = inThisVessel(departure.vesselKind);
          if (remaining === 0) {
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
          if (input.ticketCount > remaining) {
            throw new BoardingError(
              "TICKET_LIMIT_REACHED",
              remaining === 1
                ? `El pasajero ya tiene ${existing.activeTickets} boletos ${vesselRef}. Solo puede comprar 1 más.`
                : `El pasajero ya tiene ${existing.activeTickets} boletos ${vesselRef}. Solo puede comprar hasta ${remaining} más.`,
              {
                passengerName: passenger.fullName,
                activeTickets: existing.activeTickets,
                remaining,
                requested: input.ticketCount,
                maxTickets: MAX_QR_TICKETS,
              },
            );
          }
          const passengerHasOwnSeat = existing.hasOwnSeat;

          if (
            deps.store.hasUsedQrCode &&
            (await deps.store.hasUsedQrCode(tx, scanned.credentialId, scanned.timeStep))
          ) {
            throw new BoardingError("QR_REJECTED", qrRejectMessage("ALREADY_USED"), {
              reason: "ALREADY_USED",
            });
          }

          let split = { current: input.ticketCount, reserved: 0 };
          if (wantsOverflow) {
            let nextAvailable = 0;
            if (nextDeparture) {
              const nextRawAvailable = Math.max(
                0,
                nextDeparture.passengerCapacity - nextDeparture.occupiedSeats,
              );
              const nextExisting = await deps.store.getPassengerDepartureBoardings(
                tx,
                nextDeparture.id,
                passenger.id,
                { lock: false },
              );
              nextAvailable = Math.min(
                nextRawAvailable,
                remainingQrTickets(nextExisting.activeTickets),
              );
            }
            split = splitTicketsAcrossDepartures({
              requested: input.ticketCount,
              currentAvailable,
              next: nextDeparture && nextAvailable > 0 ? { available: nextAvailable } : null,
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

          const allCompanions = passengerHasOwnSeat;
          const extraVehicle = allCompanions && vehicle !== null;
          const appDiscountActive =
            passenger.discount !== null && isDiscountActive(passenger.discount, at);

          if (input.physicalCredential && departure.vesselKind !== "BOAT") {
            throw new BoardingError(
              "PHYSICAL_CREDENTIAL_NOT_ALLOWED",
              "El descuento por credencial en taquilla solo aplica en Lancha.",
            );
          }

          const hasActiveDiscounted =
            !allCompanions &&
            departure.vesselKind === "BOAT" &&
            (appDiscountActive || input.physicalCredential !== undefined)
              ? await deps.store.hasActiveDiscountedBoarding(tx, passenger.id)
              : false;

          const appDiscountResolution = allCompanions
            ? { effectiveDiscount: null, discountAlreadyInUse: false }
            : resolveDiscountForBoarding({
                discount: passenger.discount,
                hasActiveDiscountedBoarding: hasActiveDiscounted,
                vesselKind: departure.vesselKind,
                at,
              });

          const physicalResolution = allCompanions
            ? { discount: null, discountAlreadyInUse: false }
            : resolvePhysicalCredentialDiscount({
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
            !allCompanions && !appDiscountActive && physicalResolution.discount !== null
              ? (input.physicalCredential ?? null)
              : null;

          const fares = await deps.store.listFares(tx, departure.vesselKind, at);
          const strategy = createFareStrategy(departure.vesselKind);

          const currentCompanionCount = split.current - 1;
          const reservedCount = split.reserved;
          const pedestrianCompanionCount =
            allCompanions && !extraVehicle
              ? split.current + reservedCount
              : currentCompanionCount + reservedCount;
          const companionFare =
            pedestrianCompanionCount > 0
              ? strategy.resolve({ vehicleTypeId: null, discount: null }, fares, at)
              : null;

          const holderFare = extraVehicle
            ? strategy.resolve({ vehicleTypeId: vehicle!.vehicleTypeId, discount: null }, fares, at)
            : allCompanions
              ? companionFare!
              : strategy.resolve(
                  {
                    vehicleTypeId: vehicle?.vehicleTypeId ?? null,
                    discount: effectiveDiscount,
                  },
                  fares,
                  at,
                );

          const currentTotal =
            companionFare && currentCompanionCount > 0
              ? holderFare.amount.add(companionFare.amount.multiply(currentCompanionCount))
              : holderFare.amount;
          const reservedTotal =
            companionFare && reservedCount > 0
              ? companionFare.amount.multiply(reservedCount)
              : Money.zero();
          const grandTotal = currentTotal.add(reservedTotal);

          const balance = await deps.store.getBalance(tx, passenger.id);
          if (!balance) {
            throw new BoardingError("PASSENGER_NOT_ACTIVE", "El pasajero no tiene monedero.");
          }
          assertEnoughBalance(balance, grandTotal);

          const seats = lowestFreeSeats(
            departure.activeSeats,
            split.current,
            departure.passengerCapacity,
          );
          const seatNumber = seats[0]!;
          let firstTicketCode: string | null = null;
          if (allCompanions) {
            if (!deps.ticketCodes) {
              throw new Error("TicketCodeGenerator es requerido para boletos de acompañantes.");
            }
            firstTicketCode = deps.ticketCodes.generate();
          }
          const companions: CompanionBoardingData[] = [];
          if (companionFare && currentCompanionCount > 0) {
            if (!deps.ticketCodes) {
              throw new Error("TicketCodeGenerator es requerido para boletos de acompañantes.");
            }
            for (let i = 1; i < split.current; i += 1) {
              companions.push({
                seatNumber: seats[i]!,
                fareId: companionFare.fareId,
                fareCategory: companionFare.category,
                amount: companionFare.amount,
                ticketCode: deps.ticketCodes.generate(),
              });
            }
          }

          const reservedTickets: CompanionBoardingData[] = [];
          let reservedSeats: number[] = [];
          if (reservedCount > 0) {
            if (!nextDeparture || !companionFare) {
              throw new BoardingError(
                "NOT_ENOUGH_SEATS",
                currentAvailable === 1
                  ? "Solo queda 1 lugar."
                  : `Solo quedan ${currentAvailable} lugares.`,
                { available: currentAvailable, requested: input.ticketCount },
              );
            }
            if (!deps.ticketCodes) {
              throw new Error("TicketCodeGenerator es requerido para boletos apartados.");
            }
            if (!deps.store.createReservedBoarding || !deps.store.occupyReservedSeats) {
              throw new Error(
                "El almacén de abordaje no soporta apartar boletos en la siguiente lancha.",
              );
            }
            reservedSeats = lowestFreeSeats(
              nextDeparture.activeSeats,
              reservedCount,
              nextDeparture.passengerCapacity,
            );
            for (const reservedSeat of reservedSeats) {
              reservedTickets.push({
                seatNumber: reservedSeat,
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
              totalAmount: currentTotal,
              firstTicketAsCompanion: allCompanions,
              firstTicketCode,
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
                ticketCount: split.current,
                fareId: holderFare.fareId,
                fareCategory: holderFare.category,
                amountCents: holderFare.amount.cents,
                totalCents: currentTotal.cents,
                discountAlreadyInUse,
                physicalCredential: appliedPhysicalCredential,
                vehicleId: vehicle?.id ?? null,
                extraVehicle,
                dockId,
                deviceId,
              },
            },
          );

          let balanceAfterCents = created.balanceAfter.cents;
          let reservedConfirmation: ReservedBoardingConfirmation | null = null;

          if (reservedCount > 0 && nextDeparture) {
            const reservedCreated = await deps.store.createReservedBoarding!(
              tx,
              {
                departureId: nextDeparture.id,
                vesselName: nextDeparture.vesselName,
                passengerId: passenger.id,
                originSaleId: created.saleId,
                tickets: reservedTickets,
                totalAmount: reservedTotal,
                registeredById: actor.adminId,
                deviceId,
                at,
              },
              {
                userId: actor.adminId,
                action: "QR_BOARDING_RESERVED_NEXT",
                details: {
                  departureId: nextDeparture.id,
                  ticketCount: reservedCount,
                  seatNumbers: reservedSeats,
                  totalCents: reservedTotal.cents,
                  originSaleId: created.saleId,
                },
              },
            );

            await deps.store.occupyReservedSeats!(tx, {
              departureId: nextDeparture.id,
              seats: reservedCount,
              passengerCapacity: nextDeparture.passengerCapacity,
            });

            balanceAfterCents = reservedCreated.balanceAfter.cents;
            reservedConfirmation = {
              departureId: nextDeparture.id,
              vesselName: nextDeparture.vesselName,
              vesselCode: nextDeparture.vesselCode,
              seats: reservedSeats,
              ticketCodes: reservedTickets.map((t) => t.ticketCode),
              totalCents: reservedTotal.cents,
            };
          }

          const occupied = await deps.store.occupySeat(tx, {
            departureId: departure.id,
            vehicleSpace: vehicle?.vehicleSpace ?? null,
            seats: split.current,
            closeWhenFull: isFullAfterBoarding(departure, split.current),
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
            totalCents: grandTotal.cents,
            balanceAfterCents,
            discountType,
            discountAlreadyInUse,
            physicalCredential: appliedPhysicalCredential,
            companionTickets: [
              ...(allCompanions && firstTicketCode
                ? [
                    {
                      seatNumber,
                      ticketCode: firstTicketCode,
                      amountCents: holderFare.amount.cents,
                    },
                  ]
                : []),
              ...companions.map((c) => ({
                seatNumber: c.seatNumber,
                ticketCode: c.ticketCode,
                amountCents: c.amount.cents,
              })),
            ],
            reserved: reservedConfirmation,
            vehicle: vehicle
              ? {
                  plate: vehicle.plate,
                  vehicleTypeName: vehicle.vehicleTypeName,
                  color: vehicle.color ?? null,
                }
              : null,
            extraVehicle,
            departureClosed: occupied.departureClosed,
          };
        }),
      );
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
