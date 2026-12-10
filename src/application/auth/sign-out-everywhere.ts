import { systemClock, type Clock } from "@/application/shared/ports";
import type { Role } from "@/domain/auth/roles";
import { DomainError } from "@/domain/shared/domain-error";

import type { SignOutEverywhereRepository, SignOutEverywhereResult } from "./ports";

export interface SignOutEverywhereActor {
  userId: string;
  role: Role;
}

export interface SignOutEverywhereDeps {
  repository: SignOutEverywhereRepository;
  clock?: Clock;
}

/**
 * Cierra la sesión del pasajero en todos sus dispositivos (RF-038):
 * borra todas sus sesiones, revoca sus credenciales QR activas, borra sus suscripciones push
 * y deja registro en la bitácora dentro de una sola transacción.
 */
export function createSignOutEverywhere(deps: SignOutEverywhereDeps) {
  const clock = deps.clock ?? systemClock;

  return async function signOutEverywhere(
    actor: SignOutEverywhereActor,
  ): Promise<SignOutEverywhereResult> {
    if (!actor.userId || actor.role !== "PASSENGER") {
      throw new DomainError(
        "FORBIDDEN",
        "Solo los pasajeros pueden cerrar sesión en todos sus dispositivos.",
      );
    }

    return deps.repository.signOutEverywhere(actor.userId, clock.now());
  };
}
